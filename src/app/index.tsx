import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function WelcomeScreen() {
  const [showSetup, setShowSetup] = useState(false);

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.brand}>SiteTrace</Text>
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.title}>
            {showSetup ? "Set up this station" : "Welcome to SiteTrace Station"}
          </Text>
          <Text style={styles.body}>
            {showSetup
              ? "Mount the phone upright, point the camera toward the label area, and have the station pairing code ready."
              : "Pair this phone once. It will capture assigned checks and send them when connected."}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowSetup(!showSetup)}
          style={styles.button}
        >
          <Text style={styles.buttonText}>
            {showSetup ? "Back to welcome" : "Set up this station"}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F6F7FB" },
  content: {
    flexGrow: 1,
    justifyContent: "space-between",
    padding: 24,
    gap: 32,
  },
  brand: { fontSize: 22, fontWeight: "700", color: "#4F46E5" },
  section: { gap: 16 },
  title: { fontSize: 36, fontWeight: "700", color: "#20223D", textAlign: "center" },
  body: { fontSize: 18, lineHeight: 27, color: "#515D73" },
  button: {
    alignItems: "center",
    backgroundColor: "#4F46E5",
    borderRadius: 12,
    padding: 16,
  },
  buttonText: { fontSize: 16, fontWeight: "700", color: "white" },
});
