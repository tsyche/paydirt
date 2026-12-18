import { ConversationProvider } from "./components/ChoreConversation";
import { ArchiveProvider } from "./components/ArchiveActions";
import { useEffect, useReducer, useRef, useState } from "react";
import { Alert, AppState, Linking, NativeEventEmitter, NativeModules, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Button, Dialog, PaperProvider, Portal, ProgressBar, Text } from "react-native-paper";
import {
  useFonts,
  Fredoka_500Medium,
  Fredoka_600SemiBold,
  Fredoka_700Bold,
} from "@expo-google-fonts/fredoka";
import { errorMessage, type User } from "@paydirt/shared";
import { recoverPendingPhoto } from "./lib/completeWithPhoto";
import { client, pbUrl } from "./lib/client";
import { describeDownloadFailure, takeUpdateFailure, fetchLatestVersion, formatApkVersion, getInstalledVersionCode, hasReadyUpdate, installDownloadedUpdate, justUpdated, shouldUpdate, startUpdateDownload, takeInstallPending } from "./lib/appUpdate";
import { IDLE, dialogVisible, updateReducer } from "./lib/updateFlow";
import { Login } from "./screens/Login";
import { KidHome } from "./screens/KidHome";
import { SimpleKidHome } from "./screens/SimpleKidHome";
import { ParentHome } from "./screens/ParentHome";
import { AppearanceProvider, useAppearance } from "./lib/appearance";
import {
  requestNotificationPermissions,
  setupNotificationChannels,
} from "./lib/notifications";
import { storePbUrl } from "./lib/backgroundService";
import { syncUnifiedPushEndpoint } from "./lib/unifiedpush";
import { parseNotificationType, parseNotificationInboxId } from "./lib/deepLinks";
import { NtfySetup } from "./components/NtfySetup";

// A notification tap, tagged with a nonce so the same type/tab re-triggers navigation
// even if it's identical to the last one (e.g. two "spend_approved" taps in a row).
type NotificationRoute = { inboxId?: string | null; type: string | null; nonce: number };

const LAST_VERSION_KEY = "paydirt-last-version-code";
const UPDATE_POLL_MS = 15 * 60 * 1000;

function AppContent() {
  const { theme, scheme } = useAppearance();
  const [fontsLoaded] = useFonts({
    Fredoka_500Medium,
    Fredoka_600SemiBold,
    Fredoka_700Bold,
  });
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  // Set once the login-time endpoint sync has run, so the setup banner doesn't
  // flash for users whose endpoint is already registered.
  const [pushStatus, setPushStatus] = useState<{ userId: string; ready: boolean } | null>(null);
  const [ntfySetupVisible, setNtfySetupVisible] = useState(false);
  const [notificationRoute, setNotificationRoute] = useState<NotificationRoute | null>(null);
  useEffect(() => {
    if (!user || !NativeModules.PayDirtNative?.syncInboxNotificationsBefore) return;
    let disposed = false;
    let running = false;
    let again = false;
    let unsubscribe: (() => void) | undefined;
    const sync = async () => {
      if (running) { again = true; return; }
      running = true;
      try {
        do {
          again = false;
          const startedAt = Date.now();
          const ids = await client.listInboxIds(user.id);
          if (!disposed && client.currentUser?.id === user.id) {
            await NativeModules.PayDirtNative.syncInboxNotificationsBefore(ids, startedAt);
          }
        } while (again && !disposed);
      } catch { /* Offline: keep notifications until the next successful refresh. */ }
      finally { running = false; }
    };
    void sync();
    void client.subscribeToInbox(user.id, () => void sync()).then((stop) => {
      if (disposed) stop(); else unsubscribe = stop;
    }).catch(() => {});
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void sync();
    });
    return () => { disposed = true; listener.remove(); unsubscribe?.(); };
  }, [user]);
  // In-app update: the download runs in-process (not DownloadManager, which can't
  // reach LAN hosts on Android 17); this dialog shows progress and the Install button.
  const [upd, dispatchUpd] = useReducer(updateReducer, IDLE);
  const [updHidden, setUpdHidden] = useState(false);
  const updRef = useRef(upd);
  updRef.current = upd;
  const updUrlRef = useRef("");

  function beginUpdate(url: string) {
    updUrlRef.current = url;
    setUpdHidden(false);
    dispatchUpd({ type: "start" });
    void startUpdateDownload(url).then((started) => {
      // false + still "downloading" with no native download means it never started.
      if (!started && updRef.current.phase === "downloading" && updRef.current.percent === 0) {
        dispatchUpd({ type: "failed", reason: 1 });
      }
    });
  }

  async function installNow() {
    const r = await installDownloadedUpdate();
    if (r === "permission") {
      Alert.alert("Allow installs", "Turn on 'Allow from this source' for PayDirt, go back, then tap Install again.");
    } else if (r === "missing" || r === "error") {
      dispatchUpd({ type: "failed", reason: 1 });
    }
  }

  useEffect(() => {
    // Set up notification channels and persist the PB URL. The permission prompt waits
    // for sign-in (below): asking at launch put the system dialog on top of the
    // first frame and stole window focus (ANR "waiting for FocusEvent").
    setupNotificationChannels();
    storePbUrl(pbUrl);

    // The AsyncAuthStore loads from AsyncStorage asynchronously; listen for
    // the onChange event so we pick up the restored session after it loads.
    let active = true;
    let restoredId: string | undefined;
    const restore = () => {
      const saved = client.currentUser;
      if (saved && saved.id !== restoredId) {
        restoredId = saved.id;
        setReady(false);
        void client.refreshSession().then(() => {
          if (!active) return;
          setUser(client.currentUser);
          setReady(true);
        });
      } else {
        setUser(saved);
        setReady(true);
      }
    };
    const unsub = client.pb.authStore.onChange(restore);
    restore();
    const foreground = AppState.addEventListener("change", (state) => {
      if (state === "active") void client.refreshSession();
    });
    return () => { active = false; unsub(); foreground.remove(); };
  }, []);

  useEffect(() => {
    if (user) void requestNotificationPermissions();
  }, [user?.id]);

  // Android can kill the app while the camera is open; finish that photo submission.
  useEffect(() => {
    if (user?.role !== "child") return;
    recoverPendingPhoto()
      .then((sent) => { if (sent) Alert.alert("Photo sent", "Your photo was submitted. It is waiting for a parent to check."); })
      .catch((e) => Alert.alert("Photo not sent", `${errorMessage(e)} Please take the photo again.`));
  }, [user?.id]);

  // Notification deep links: UnifiedPushReceiver.kt attaches a paydirt://notification
  // PendingIntent to each Android notification. getInitialURL covers a cold start (app
  // launched by the tap); the "url" listener covers a warm start (app already running,
  // relies on MainActivity.onNewIntent forwarding the new intent).
  useEffect(() => {
    function handleUrl(url: string | null | undefined) {
      if (!url?.startsWith("paydirt://")) return;
      setNotificationRoute({ type: parseNotificationType(url), inboxId: parseNotificationInboxId(url), nonce: Date.now() });
    }

    Linking.getInitialURL().then(handleUrl).catch(() => {});
    const sub = Linking.addEventListener("url", ({ url }) => handleUrl(url));
    return () => sub.remove();
  }, []);

  // After an in-app update the process is killed and relaunched by the user;
  // confirm the new build is the one running.
  useEffect(() => {
    void (async () => {
      const installed = await getInstalledVersionCode();
      if (!installed) return;
      try {
        const raw = await AsyncStorage.getItem(LAST_VERSION_KEY);
        const last = raw === null ? null : Number(raw);
        if (justUpdated(last, installed)) {
          Alert.alert("PayDirt updated", `You're now on build ${installed}.`);
        }
        await AsyncStorage.setItem(LAST_VERSION_KEY, String(installed));
      } catch {
        // storage unavailable: skip the announcement
      }
    })();
  }, []);

  // Tier 2 app auto-update: check for a newer native APK on start, on resume,
  // and every UPDATE_POLL_MS while foregrounded; prompt to download + install
  // whenever one is available. `prompting` keeps alerts from stacking.
  useEffect(() => {
    let cancelled = false;
    let prompting = false;
    const emitter = NativeModules.PayDirtNative ? new NativeEventEmitter(NativeModules.PayDirtNative) : null;
    const subs = [
      emitter?.addListener("PayDirtUpdateProgress", (p: number) => dispatchUpd({ type: "progress", percent: p })),
      emitter?.addListener("PayDirtUpdateReady", () => { setUpdHidden(false); dispatchUpd({ type: "ready" }); }),
      emitter?.addListener("PayDirtUpdateFailed", (r: number) => {
        void takeUpdateFailure(); // clear the stored copy so it doesn't show twice
        setUpdHidden(false);
        dispatchUpd({ type: "failed", reason: r });
      }),
    ];
    // A finished download can outlive the app process (granting "Install unknown apps"
    // often restarts it): restore the ready dialog, and continue the install if the
    // user was just sent to the permission screen. True = an update is already staged.
    async function resume(): Promise<boolean> {
      let staged = updRef.current.phase === "ready";
      if (updRef.current.phase === "idle" && (await hasReadyUpdate())) {
        staged = true;
        setUpdHidden(false);
        dispatchUpd({ type: "ready" });
      }
      if (staged && (await takeInstallPending())) await installNow();
      return staged;
    }
    async function check() {
      if (prompting || updRef.current.phase !== "idle") return;
      const latest = await fetchLatestVersion(pbUrl);
      if (cancelled || prompting || !latest || !latest.downloadUrl) return;
      const installed = await getInstalledVersionCode();
      if (!shouldUpdate(installed, latest.versionCode)) return;
      prompting = true;
      Alert.alert(
        "Update available",
        `PayDirt ${formatApkVersion(latest)} is available. Download and install now?`,
        [
          { text: "Later", style: "cancel", onPress: () => { prompting = false; } },
          {
            text: "Update",
            onPress: () => {
              prompting = false;
              beginUpdate(latest.downloadUrl);
            },
          },
        ],
        { onDismiss: () => { prompting = false; } },
      );
    }
    void resume().then((staged) => { if (!staged) void check(); });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void check();
    }, UPDATE_POLL_MS);
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      setUpdHidden(false); // bring a hidden "ready" dialog back on return
      void takeUpdateFailure().then((r) => { if (r) dispatchUpd({ type: "failed", reason: r }); });
      void resume().then((staged) => { if (!staged) void check(); });
    });
    return () => {
      cancelled = true;
      clearInterval(timer);
      sub.remove();
      subs.forEach((x) => x?.remove());
    };
  }, []);

  // The distributor can register or rotate its endpoint after sign-in.
  // Recheck the local file while active. Only a changed endpoint needs a PATCH.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let syncing = false;
    let checked = false;
    async function syncEndpoint(id: string) {
      if (syncing) return;
      syncing = true;
      try {
        const ready = await syncUnifiedPushEndpoint(id);
        if (!active) return;
        setPushStatus((previous) => previous?.userId === id && previous.ready === ready ? previous : { userId: id, ready });
        if (!checked && !ready) setNtfySetupVisible(true);
        checked = true;
      } finally {
        syncing = false;
      }
    }
    void syncEndpoint(userId);
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void syncEndpoint(userId);
    }, 5000);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void syncEndpoint(userId);
    });
    return () => { active = false; clearInterval(timer); listener.remove(); };
  }, [userId]);

  function logout() {
    client.logout();
    setPushStatus(null);
    setNtfySetupVisible(false);
    setUser(null);
  }

  const ntfySetupNeeded = !!user && pushStatus?.userId === user.id && !pushStatus.ready;

  function renderScreen() {
    if (!ready || !fontsLoaded) return null;
    if (!user) return <Login onLogin={setUser} />;
    if (user.role === "child") {
      return user.simplified_mode
        ? <SimpleKidHome user={user} onLogout={logout} />
        : <KidHome user={user} onLogout={logout} notificationRoute={notificationRoute} />;
    }
    return <ParentHome
      user={user}
      onLogout={logout}
      notificationRoute={notificationRoute}
      notificationSetupNeeded={ntfySetupNeeded}
      onOpenNotificationSetup={() => setNtfySetupVisible(true)}
    />;
  }

  return (
    <PaperProvider theme={theme}>
      <ArchiveProvider key={user?.id ?? "guest"} userId={user?.id}>
      {/* Paint the screen background: without it the native window colour (dark
          under a dark system theme) shows through behind the in-app light theme. */}
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <ConversationProvider key={user?.id ?? "guest"} userId={user?.id} notificationRoute={notificationRoute}>{renderScreen()}</ConversationProvider>
      </View>
      {user && ntfySetupNeeded && ntfySetupVisible && (
        <NtfySetup
          visible
          user={user}
          onComplete={() => {
            setPushStatus({ userId: user.id, ready: true });
            setNtfySetupVisible(false);
          }}
          onDismiss={() => setNtfySetupVisible(false)}
        />
      )}
      <Portal>
        <Dialog
          visible={dialogVisible(upd, updHidden)}
          onDismiss={() => (upd.phase === "downloading" ? setUpdHidden(true) : dispatchUpd({ type: "dismiss" }))}
        >
          <Dialog.Title>
            {upd.phase === "ready" ? "Update ready" : upd.phase === "failed" ? "Update failed" : "Downloading update"}
          </Dialog.Title>
          <Dialog.Content>
            {upd.phase === "downloading" && (
              <>
                <ProgressBar progress={upd.percent / 100} style={{ marginBottom: 12 }} />
                <Text>{upd.percent}%. You can keep using the app while this finishes.</Text>
              </>
            )}
            {upd.phase === "ready" && <Text>Tap Install, then reopen PayDirt when it finishes.</Text>}
            {upd.phase === "failed" && <Text>{describeDownloadFailure(upd.reason)}</Text>}
          </Dialog.Content>
          <Dialog.Actions>
            {upd.phase === "downloading" && <Button onPress={() => setUpdHidden(true)}>Hide</Button>}
            {upd.phase === "ready" && (
              <>
                <Button onPress={() => setUpdHidden(true)}>Later</Button>
                <Button mode="contained" onPress={() => void installNow()}>Install</Button>
              </>
            )}
            {upd.phase === "failed" && (
              <>
                <Button onPress={() => dispatchUpd({ type: "dismiss" })}>Close</Button>
                {updUrlRef.current !== "" && <Button onPress={() => beginUpdate(updUrlRef.current)}>Try again</Button>}
              </>
            )}
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      </ArchiveProvider>
    </PaperProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppearanceProvider>
        <AppContent />
      </AppearanceProvider>
    </SafeAreaProvider>
  );
}
