import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import type { QueueState } from "@/domain/playback";
import { getTransport } from "@/contracts/transport";
import { useDjStation } from "@/features/dj/station";
import { useT } from "@/i18n";
import { jamStore, selectFollowing, useJamStore } from "@/jam/store";
import { haptics } from "@/lib/haptics";
import { getPlaybackView } from "@/remote/mirror";
import { remoteStore, useRemoteStore } from "@/remote/store";
import { afterUndo, appendEdit, canEditQueue, editMatches, projectedEdit, type QueueEdit } from "./queueEdits";
import { removedEntry, undoPlan } from "./queueSections";

const remoteDevice = (s: ReturnType<typeof remoteStore.getState>) =>
  s.role === "controller" ? s.activeDeviceId : null;

const UNDO_MS = 6000;

export function useQueueEdits(state: QueueState) {
  const { queueOrder: order, queueIndex: index } = state;
  const t = useT();
  const device = useRemoteStore(remoteDevice);
  const jamId = useJamStore(s => s.jam?.id ?? null);
  const following = useJamStore(selectFollowing);
  const dj = useDjStation(s => s.active);
  const [history, setHistory] = useState<QueueEdit[]>([]);
  const [motion, setMotion] = useState<{ from: number; to: number; at: number }>();
  const last = history.at(-1);
  const announced = useRef<QueueEdit | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const expire = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setHistory([]), UNDO_MS);
  }, []);

  const canWrite = useCallback(() => {
    const jam = jamStore.getState();
    return !dj && !selectFollowing(jam) && (jam.jam?.id ?? null) === jamId &&
      remoteDevice(remoteStore.getState()) === device;
  }, [device, jamId, dj]);

  const edit = useCallback((from: number, to: number | null, animate = true) => {
    const before = getPlaybackView();
    if (!canWrite() || before.queueOrder !== order || before.queueIndex !== index ||
        !canEditQueue(before, from, to)) return;
    const transport = getTransport();
    if (to == null) transport.removeFromQueue(from);
    else transport.reorderQueue(from, to);
    const after = device ? projectedEdit(before, from, to) : getPlaybackView();
    if (after.queueOrder === before.queueOrder) return;
    const title = before.queue[before.queueOrder[from]!]!.title;
    const key = to == null ? "native.player.queueRemoved" :
      to === index + 1 ? "components.music.QueuePanel.movedNext" :
      to === order.length - 1 ? "components.music.QueuePanel.movedLast" : "components.music.QueuePanel.moved";
    const message = t(key, { title, position: (to ?? index) - index });
    setHistory(old => appendEdit(old, { before, after, from, to, device, jamId, message }));
    if (animate && !device && from > index) {
      setMotion({ at: Date.now(), from: from - index - 1, to: to == null ? -1 : to - index - 1 });
    }
    haptics.select();
    expire();

  }, [order, index, t, device, jamId, expire, canWrite]);

  const undo = useCallback(() => {
    const current = getPlaybackView();
    if (!last || !canWrite() || !editMatches(last, current, device, jamId)) return;
    const transport = getTransport();
    if (device) {
      // The existing remote protocol only accepts positional operations.
      if (last.to != null) transport.reorderQueue(last.to, last.from);
      else {
        const { queue, queueOrder } = last.before;
        const entry = removedEntry(queue[queueOrder[last.from]!]!, last.from, queueOrder.length);
        const plan = undoPlan(entry, current.queueOrder.length);
        if (!plan) return;
        transport.addToQueue(plan.add);
        if (plan.from !== plan.to) transport.reorderQueue(plan.from, plan.to);
      }
    } else {
      if (!transport.undoQueueEdit?.(last.after, last.before)) return;
      if (last.from > index) {
        setMotion({ at: Date.now(), from: last.to == null ? -1 : last.to - index - 1, to: last.from - index - 1 });
      }
    }
    haptics.select();
    if (!device) AccessibilityInfo.announceForAccessibility(t("native.player.queueRestored"));
    const previous = afterUndo(history, getPlaybackView());
    announced.current = previous.at(-1);
    setHistory(previous);
    expire();
  }, [history, last, index, device, jamId, canWrite, expire, t]);

  const visible = last && !following && !dj && editMatches(last, state, device, jamId);
  useEffect(() => {
    if (visible && last && announced.current !== last) {
      announced.current = last;
      AccessibilityInfo.announceForAccessibility(last.message);
    }
  }, [visible, last]);
  return { edit, undo, following, motion, message: visible ? last.message : null };
}
