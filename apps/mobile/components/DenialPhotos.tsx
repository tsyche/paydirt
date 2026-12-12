import { useEffect, useState } from "react";
import { Image, View } from "react-native";
import { Button, Text } from "react-native-paper";
import * as ImagePicker from "expo-image-picker";
import { errorMessage, type ChoreMessage } from "@paydirt/shared";
import { client, pbUrl } from "../lib/client";

export async function sendBackWithPhotos(id: string, reason: string, assets: ImagePicker.ImagePickerAsset[]) {
  if (!assets.length) return client.rejectAssignment(id, reason);
  const [{ File }, { fetch }] = await Promise.all([import("expo-file-system"), import("expo/fetch")]);
  const form = new FormData();
  form.append("reason", reason);
  for (const asset of assets) form.append("photos", new File(asset.uri));
  const response = await fetch(`${pbUrl}/api/paydirt/assignments/${encodeURIComponent(id)}/reject-with-photos`, {
    method: "POST", headers: { Authorization: client.pb.authStore.token }, body: form,
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => null);
    throw new Error(failure?.data?.denial_photos?.message || failure?.message || "Couldn’t send the chore back.");
  }
}

export function DenialPhotoPicker({ assets, onChange, disabled }: {
  assets: ImagePicker.ImagePickerAsset[];
  onChange: (photos: ImagePicker.ImagePickerAsset[]) => void;
  disabled: boolean;
}) {
  const [error, setError] = useState("");
  async function pick() {
    setError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: "images", allowsMultipleSelection: true, selectionLimit: 3 - assets.length, quality: 0.8,
      });
      if (result.canceled) return;
      if (result.assets.some((asset) => (asset.fileSize ?? 0) > 5 * 1024 * 1024)) {
        setError("Choose JPEG, PNG, or WebP photos under 5 MB each.");
        return;
      }
      onChange([...assets, ...result.assets].slice(0, 3));
    } catch (e) { setError(errorMessage(e)); }
  }
  return <View>
    <Button icon="image-plus" disabled={disabled || assets.length >= 3} onPress={() => void pick()}>Attach photos</Button>
    {assets.map((asset, index) => <Button key={`${asset.uri}-${index}`} disabled={disabled} onPress={() => onChange(assets.filter((_, i) => i !== index))}>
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
