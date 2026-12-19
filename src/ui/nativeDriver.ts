import { Platform } from "react-native";

/**
 * `useNativeDriver` for animations that may loop. The web has no native
 * driver, and react-native-web's Animated.loop still asks the animation
 * whether it "uses the native driver": with `true` it hands the loop to a
 * native module that is not there, and the animation plays ONCE and stops
 * (the assistant's mark froze after 3 s, 2026-12-19). `false` on the web
 * keeps the loop on the JS clock, which is what the web does anyway.
 */
export const NATIVE_DRIVER = Platform.OS !== "web";
