import { useEffect, useState } from "react";
import { Image, View } from "react-native";
import { Button, Text } from "react-native-paper";
import * as ImagePicker from "expo-image-picker";
import { errorMessage, type ChoreMessage } from "@paydirt/shared";
import { client, pbUrl } from "../lib/client";

export async function sendBackWithPhotos(id: string, reason: string, assets: ImagePicker.ImagePickerAsset[]) {
  if (!assets.length) return client.rejectAssignment(id, reason);
  return uploadDecisionPhotos(id, reason, assets);
}

export async function approveWithPhotos(id: string, percent: number, reason: string, assets: ImagePicker.ImagePickerAsset[]) {
  if (!assets.length) return client.approveAssignment(id, percent, reason);
  return uploadDecisionPhotos(id, reason, assets, percent);
}

async function uploadDecisionPhotos(id: string, reason: string, assets: ImagePicker.ImagePickerAsset[], percent?: number) {
  const [{ File }, { fetch }] = await Promise.all([import("expo-file-system"), import("expo/fetch")]);
  const form = new FormData();
  form.append("reason", reason);
  if (percent !== undefined) form.append("credit_percent", String(percent));
  for (const asset of assets) form.append("photos", new File(asset.uri));
  const decision = percent === undefined ? "reject" : "approve";
  const response = await fetch(`${pbUrl}/api/paydirt/assignments/${encodeURIComponent(id)}/${decision}-with-photos`, {
    method: "POST", headers: { Authorization: client.pb.authStore.token }, body: form,
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => null);
    throw new Error(failure?.data?.denial_photos?.message || failure?.message || "Couldn’t save the chore review.");
  }
}

export function DenialPhotoPicker({ assets, onChange, disabled }: {
  assets: ImagePicker.ImagePickerAsset[];
  onChange: (photos: ImagePicker.ImagePickerAsset[]) => void;
  disabled: boolean;
}) {
  const [error, setError] = useState("");
  const [capturing, setCapturing] = useState(false);
  async function capture() {
    if (capturing || disabled || assets.length >= 3) return;
    setCapturing(true);
    setError("");
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (permission.status !== "granted") { setError("Camera permission is needed to take a reference photo."); return; }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: "images", quality: 0.7 });
      if (result.canceled) return;
      if (result.assets.some((asset) => (asset.fileSize ?? 0) > 5 * 1024 * 1024)) {
        setError("Take a photo under 5 MB.");
        return;
      }
      onChange([...assets, ...result.assets].slice(0, 3));
    } catch (e) { setError(errorMessage(e)); }
    finally { setCapturing(false); }
  }
  return <View>
    <Button icon="camera" disabled={disabled || capturing || assets.length >= 3} onPress={() => void capture()}>Take photo</Button>
    {assets.map((asset, index) => <Button key={`${asset.uri}-${index}`} disabled={disabled || capturing} onPress={() => onChange(assets.filter((_, i) => i !== index))}>
      {`Remove photo ${index + 1}`}
    </Button>)}
    {!!error && <Text accessibilityRole="alert">{error}</Text>}
  </View>;
}

export function DenialPhotos({ message }: { message: ChoreMessage }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void client.denialPhotoUrls(message).then((value) => { if (active) setUrls(value); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [message]);
  return <View style={{ gap: 6 }}>
    {urls.map((uri, index) => <Image key={uri} source={{ uri }} accessible accessibilityLabel={`Reference photo ${index + 1}`}
      resizeMode="contain" style={{ width: "100%", height: 190 }} onError={() => setError(true)} />)}
    {error && <Text>Couldn’t load the reference photos.</Text>}
  </View>;
}
