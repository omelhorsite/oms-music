import React, { useEffect, useState } from "react";
import { Animated } from "react-native";
import { onAccountChange } from "@/lib/accountScope";
import { useTween } from "@/ui/motion";
import { previewSuggestions, type SearchSuggestion } from "./results";

/** Exact cache hits always win. While the network catches up, re-filter
 * the last response locally. Never keep a preview in the query cache. */
export const useInstantSuggestions = (
  term: string, exact: SearchSuggestion[], waiting: boolean,
): SearchSuggestion[] => {
  const [snapshot, setSnapshot] = useState({ seen: exact, hits: exact });
  useEffect(() => onAccountChange(() => setSnapshot((s) => ({ seen: s.seen, hits: [] }))), []);
  const preview = !!term && waiting && !exact.length;
  if (!preview && snapshot.seen !== exact) setSnapshot({ seen: exact, hits: exact });
  return preview ? previewSuggestions(snapshot.hits, term) : exact;
};

/** Rows retain their keys as matches arrive. Measure the actual displacement
 * instead of assuming a fixed line height with Dynamic Type. */
export const SuggestionMotion = ({ index, children }: { index: number; children: React.ReactNode }) => {
  const [height, setHeight] = useState(56);
  const position = useTween(index, { duration: 180 });
  const offset = position.interpolate({
    inputRange: [index - 1, index, index + 1],
    outputRange: [-height, 0, height],
    extrapolate: "extend",
  });
  return (
    <Animated.View
      onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
      style={{ transform: [{ translateY: offset }] }}
    >
      {children}
    </Animated.View>
  );
};
