import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button, Text } from "react-native-paper";
import type { Household, User } from "@paydirt/shared";
import { client } from "../lib/client";
import { ActivityHeatmap } from "./ActivityHeatmap";

type ActivityProps = {
  user: User;
  currencyName: string;
  monthOnly: boolean;
  revision: unknown;
};

export function KidActivity({ user, household, currencyName, monthOnly, revision }: ActivityProps & { household: Household }) {
  return (
    <View>
      <ActivityHeatmap childIds={[user.id]} title="My chore activity" currencyName={currencyName} monthOnly={monthOnly} revision={revision} />
      {household.kids_see_heatmaps && (
        <SiblingActivity key={user.id} user={user} currencyName={currencyName} monthOnly={monthOnly} revision={revision} />
      )}
    </View>
  );
}

function SiblingActivity({ user, currencyName, monthOnly, revision }: ActivityProps) {
  const [siblings, setSiblings] = useState<User[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [failed, setFailed] = useState(false);
  const selected = siblings.find((sibling) => sibling.id === selectedId);

  useEffect(() => {
    let current = true;
    void client.listChildren(user.household).then((kids) => {
      if (current) setSiblings(kids.filter((kid) => kid.id !== user.id));
    }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [user.household, user.id]);

  if (failed) return <Text accessibilityRole="alert">Could not load siblings.</Text>;
  if (siblings.length === 0) return null;
  return (
    <View>
      <Text variant="titleSmall" accessibilityRole="header">Sibling chore activity</Text>
      <View style={styles.choices}>
        {siblings.map((sibling) => (
          <Button key={sibling.id} mode={selectedId === sibling.id ? "contained-tonal" : "outlined"}
            accessibilityState={{ expanded: selectedId === sibling.id }}
            onPress={() => setSelectedId((id) => id === sibling.id ? "" : sibling.id)}>
            {sibling.display_name}
          </Button>
        ))}
      </View>
      {selected && (
        <ActivityHeatmap key={selected.id} childIds={[]} siblingId={selected.id} title={`${selected.display_name}’s chore activity`}
          currencyName={currencyName} monthOnly={monthOnly} revision={revision} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 4 },
});
