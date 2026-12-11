import { useLayoutEffect, useRef, useState } from 'react';
import { Animated, PanResponder } from 'react-native';
import { tapLight } from '../../utils/haptics';

// The card shrinks a little when it is picked up, so it stops covering the
// row underneath it — and that is what says "this is in your hand now".
const DRAG_SCALE = 0.95;
// Within this far of the list's OWN top or bottom edge, the list scrolls
// under the finger, so a row can be carried from the end of a long list to the
// front without letting go. Measured against the list's box, not the window:
// the header and the water switch sit above it.
const EDGE_ZONE = 72;
const EDGE_SPEED = 11; // px per tick
const EDGE_TICK = 16;
// How long the card takes to fly to its slot when released.
const LAND_MS = 170;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Carrying rows into a new order — the machinery the old Lists screen had,
// lifted out so the new home can use it. One difference: there is no handle.
// A long press on the row picks it up (call `pickUp`), and moving the finger
// then carries it; letting go without moving puts it back (`letGo`, from the
// row's onPressOut).
//
// Everything is JS-driven on purpose. The native driver applies values on its
// own schedule, which does not line up with the React render that reorders the
// list; the mismatch shows as rows overlapping and text smearing for a frame
// at the moment of the swap.
//
// `ids` are the rows in their current order. `onDrop(ids)` gets the new order
// and returns a promise; when it rejects, the rows go back where they were.

export default function useDragReorder({ ids, onDrop }) {
  const [activeId, setActiveId] = useState(null);
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;

  const stepRef = useRef(0);
  const shiftsRef = useRef({});
  const dragY = useRef(new Animated.Value(0)).current;
  const dragScale = useRef(new Animated.Value(1)).current;
  const scrollRef = useRef(null);
  const boxRef = useRef(null);
  const boxRectRef = useRef({ top: 0, height: 0 });
  const scrollYRef = useRef(0);
  const grantScrollYRef = useRef(0);
  const lastDyRef = useRef(0);
  const autoScrollRef = useRef(null);
  const metaRef = useRef(null);
  const armedRef = useRef(null);
  // Set when a drop is waiting for the reordered list to be committed, so the
  // transforms are cleared in that same commit rather than a frame before it —
  // that frame would show the card back in its OLD slot in the OLD order.
  const pendingResetRef = useRef(false);
  const respondersRef = useRef({});

  const orderKey = ids.join('|');
  useLayoutEffect(() => {
    if (!pendingResetRef.current) return;
    pendingResetRef.current = false;
    clearTransforms();
    // Only when the order changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderKey]);

  function clearTransforms() {
    Object.values(shiftsRef.current).forEach((v) => v.setValue(0));
    dragY.setValue(0);
    dragScale.setValue(1);
    setActiveId(null);
  }

  function shiftFor(id) {
    if (!shiftsRef.current[id]) shiftsRef.current[id] = new Animated.Value(0);
    return shiftsRef.current[id];
  }

  // Rows step aside to open a gap where the card would land — the list shows
  // the outcome rather than describing it.
  function applyShifts(meta, hover) {
    const step = stepRef.current;
    idsRef.current.forEach((otherId, position) => {
      if (otherId === meta.id) return;
      let target = 0;
      if (position > meta.startIndex && position <= hover) target = -step;
      else if (position < meta.startIndex && position >= hover) target = step;
      Animated.timing(shiftFor(otherId), { toValue: target, duration: 130, useNativeDriver: false }).start();
    });
  }

  function stopAutoScroll() {
    if (autoScrollRef.current) clearInterval(autoScrollRef.current);
    autoScrollRef.current = null;
  }

  // From the finger AND the scroll position, so carrying a card while the
  // list slides underneath still targets the row you can see. The centre, with
  // Math.floor — measuring the top with Math.round left dead bands between rows.
  function updateHover() {
    const meta = metaRef.current;
    const step = stepRef.current;
    if (!meta || !step) return;
    const scrolled = scrollYRef.current - grantScrollYRef.current;
    const center = meta.startIndex * step + step / 2 + lastDyRef.current + scrolled;
    const row = clamp(Math.floor(center / step), 0, idsRef.current.length - 1);
    if (row === meta.hover) return;
    meta.hover = row;
    applyShifts(meta, row);
  }

  function maybeAutoScroll(touchY) {
    const { top, height } = boxRectRef.current;
    if (!height) return;
    const direction = touchY < top + EDGE_ZONE ? -1 : touchY > top + height - EDGE_ZONE ? 1 : 0;
    if (direction === 0) {
      stopAutoScroll();
      return;
    }
    if (autoScrollRef.current) return;
    autoScrollRef.current = setInterval(() => {
      const next = Math.max(0, scrollYRef.current + direction * EDGE_SPEED);
      if (next === scrollYRef.current) return; // already at the top
      scrollRef.current?.scrollTo({ y: next, animated: false });
      updateHover();
    }, EDGE_TICK);
  }

  function finish() {
    const meta = metaRef.current;
    metaRef.current = null;
    armedRef.current = null;
    stopAutoScroll();
    if (!meta) return;
    // The card flies to the slot it is being dropped into while the gap stays
    // open. At the end of that flight the picture is already what the
    // reordered list looks like at rest, so the data can be swapped and every
    // transform zeroed in the same instant without anything appearing to move.
    const landing = (meta.hover - meta.startIndex) * stepRef.current;
    Animated.parallel([
      Animated.timing(dragY, { toValue: landing, duration: LAND_MS, useNativeDriver: false }),
      Animated.timing(dragScale, { toValue: 1, duration: LAND_MS, useNativeDriver: false }),
    ]).start(() => {
      if (meta.hover === meta.startIndex) {
        clearTransforms();
        return;
      }
      const next = [...idsRef.current];
      const [moved] = next.splice(meta.startIndex, 1);
      next.splice(meta.hover, 0, moved);
      pendingResetRef.current = true;
      Promise.resolve(onDropRef.current(next)).catch(() => {
        pendingResetRef.current = false;
        clearTransforms();
      });
    });
  }

  function responderFor(id) {
    if (!respondersRef.current[id]) {
      respondersRef.current[id] = PanResponder.create({
        // The row's own Pressable takes the touch; this only steps in once a
        // long press has picked the row up and the finger moves.
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: () => armedRef.current === id,
        onMoveShouldSetPanResponderCapture: () => armedRef.current === id,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          const startIndex = idsRef.current.indexOf(id);
          if (startIndex === -1) {
            armedRef.current = null;
            return;
          }
          metaRef.current = { id, startIndex, hover: startIndex };
          grantScrollYRef.current = scrollYRef.current;
          lastDyRef.current = 0;
        },
        onPanResponderMove: (_, gesture) => {
          if (!metaRef.current) return;
          lastDyRef.current = gesture.dy;
          // The card follows the finger AND the scroll, so it stays under the
          // thumb while the list travels.
          dragY.setValue(gesture.dy + (scrollYRef.current - grantScrollYRef.current));
          updateHover();
          maybeAutoScroll(gesture.moveY);
        },
        onPanResponderRelease: () => finish(),
        onPanResponderTerminate: () => finish(),
      });
    }
    return respondersRef.current[id];
  }

  function pickUp(id) {
    if (metaRef.current || !idsRef.current.includes(id)) return;
    armedRef.current = id;
    // Measured now rather than on layout: the keyboard or a notice above may
    // have moved the list since.
    boxRef.current?.measureInWindow((x, y, w, h) => {
      boxRectRef.current = { top: y, height: h };
    });
    dragY.setValue(0);
    Animated.spring(dragScale, { toValue: DRAG_SCALE, useNativeDriver: false, friction: 8, tension: 90 }).start();
    tapLight();
    setActiveId(id);
  }

  // Released without moving: put it back. A drag that has started finishes
  // through the responder instead — the row's onPressOut also fires then, and
  // must not undo it.
  function letGo() {
    if (!armedRef.current || metaRef.current) return;
    armedRef.current = null;
    Animated.timing(dragScale, { toValue: 1, duration: LAND_MS, useNativeDriver: false }).start(() => setActiveId(null));
  }

  function rowProps(id) {
    const isActive = activeId === id;
    return {
      ...responderFor(id).panHandlers,
      onLayout: (e) => {
        stepRef.current = e.nativeEvent.layout.height;
      },
      style: isActive
        ? { transform: [{ translateY: dragY }, { scale: dragScale }], zIndex: 10, elevation: 8 }
        : { transform: [{ translateY: shiftFor(id) }] },
    };
  }

  return {
    activeId,
    pickUp,
    letGo,
    rowProps,
    boxProps: { ref: boxRef, collapsable: false },
    scrollProps: {
      ref: scrollRef,
      onScroll: (e) => {
        scrollYRef.current = e.nativeEvent.contentOffset.y;
      },
      scrollEventThrottle: 16,
      scrollEnabled: !activeId,
    },
  };
}
