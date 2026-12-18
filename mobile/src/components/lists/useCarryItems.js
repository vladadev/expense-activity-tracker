import { useLayoutEffect, useRef, useState } from 'react';
import { Animated, PanResponder } from 'react-native';
import { tapLight } from '../../utils/haptics';
import { dropTarget, carryOutcome, shiftInSection, lineAt } from '../../utils/carryItem';

// Carrying an item on an open list: a long press picks it up, the finger
// carries it, letting go puts it — in a new place in its own section, or into
// another one. The lists on the Lists home are carried the same way.
//
// Unlike that one (useDragReorder), rows here differ in height and sit in
// cards under section headings, and a card clips what leaves it. So the row
// in the hand is drawn as a copy above the whole list (the overlay), every row
// and heading is measured against the list's content when it is picked up,
// and where it would land is worked out from those positions
// (utils/carryItem, tested). Inside its own section the rows part to show the
// gap; over another one its heading lights up, or a line marks the place.
//
// JS-driven throughout, for the reason in rn-gotchas: a native-driven value
// lands on a different frame from the render that reorders the list.

const EDGE_ZONE = 72;
const EDGE_SPEED = 11;
const EDGE_TICK = 16;
const LAND_MS = 160;
const LIFT = 1.03;

export default function useCarryItems({ sections, collapsed, sortBy, onDrop, onPickUp }) {
  const [carried, setCarried] = useState(null); // { item, x, width, height }
  const [target, setTarget] = useState(null); // { sectionId, onHeader, lineY, own }

  const sectionsRef = useRef(sections);
  sectionsRef.current = sections;
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;
  // Read through a ref: the gesture handlers are made once per row and would
  // otherwise keep the order the list had when the row was first drawn —
  // switching to "Po ceni" afterwards was not seen, and the drop stuck.
  const sortByRef = useRef(sortBy);
  sortByRef.current = sortBy;

  const contentRef = useRef(null);
  const scrollRef = useRef(null);
  const boxRef = useRef(null);
  const rowRefs = useRef({});
  const headRefs = useRef({});
  const shifts = useRef({});
  const overlayY = useRef(new Animated.Value(0)).current;
  const overlayScale = useRef(new Animated.Value(1)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;

  const layout = useRef(null); // { rows, heads }
  const meta = useRef(null); // { id, sectionId, top, height, start, target }
  const armed = useRef(null);
  // Set once the finger has moved and the responder has the touch. The row's
  // own Pressable reports onPressOut at that moment, and it must not be taken
  // for letting go.
  const granted = useRef(false);
  const boxRect = useRef({ top: 0, height: 0 });
  const scrollY = useRef(0);
  const grantScrollY = useRef(0);
  const lastDy = useRef(0);
  const autoScroll = useRef(null);
  const pendingReset = useRef(false);
  const responders = useRef({});

  // Cleared in the same commit as the new order — see rn-gotchas.
  const layoutKey = sections.map((s) => `${s.id}:${s.open.map((i) => i._id).join(',')}`).join('|');
  useLayoutEffect(() => {
    if (!pendingReset.current) return;
    pendingReset.current = false;
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);

  function shiftFor(id) {
    if (!shifts.current[id]) shifts.current[id] = new Animated.Value(0);
    return shifts.current[id];
  }

  function reset() {
    Object.values(shifts.current).forEach((v) => v.setValue(0));
    overlayScale.setValue(1);
    overlayOpacity.setValue(1);
    meta.current = null;
    armed.current = null;
    granted.current = false;
    setTarget(null);
    setCarried(null);
  }

  function stopAutoScroll() {
    if (autoScroll.current) clearInterval(autoScroll.current);
    autoScroll.current = null;
  }

  function measure(ref) {
    return new Promise((resolve) => {
      if (!ref || !contentRef.current) return resolve(null);
      ref.measureLayout(
        contentRef.current,
        (x, y, width, height) => resolve({ x, y, width, height }),
        () => resolve(null)
      );
    });
  }

  async function measureAll() {
    const secs = sectionsRef.current;
    const rows = [];
    const heads = [];
    await Promise.all([
      ...secs.flatMap((s) =>
        s.open.map(async (item) => {
          const m = await measure(rowRefs.current[item._id]);
          if (m) rows.push({ id: String(item._id), sectionId: s.id, top: m.y, height: m.height, x: m.x, width: m.width });
        })
      ),
      ...secs.slice(1).map(async (s) => {
        const m = await measure(headRefs.current[s.id]);
        if (m) heads.push({ sectionId: s.id, top: m.y, height: m.height, folded: !!collapsedRef.current[s.id] });
      }),
    ]);
    rows.sort((a, b) => a.top - b.top);
    heads.sort((a, b) => a.top - b.top);
    return { rows, heads };
  }

  function update() {
    const m = meta.current;
    if (!m || !layout.current) return;
    const scrolled = scrollY.current - grantScrollY.current;
    const centerY = m.top + m.height / 2 + lastDy.current + scrolled;
    const t = dropTarget({
      rows: layout.current.rows,
      heads: layout.current.heads,
      rootId: sectionsRef.current[0]?.id,
      carriedId: m.id,
      centerY,
    });
    const prev = m.target;
    if (prev && prev.sectionId === t.sectionId && prev.index === t.index && prev.onHeader === t.onHeader) return;
    m.target = t;

    const own = t.sectionId === m.sectionId && !t.onHeader;
    // By price the place in its own section is not the person's to choose,
    // so the rows do not part to offer one.
    const parting = own && sortByRef.current !== 'price';
    const mine = layout.current.rows.filter((r) => r.sectionId === m.sectionId);
    mine.forEach((r, position) => {
      if (r.id === m.id) return;
      const step = parting ? shiftInSection(position, m.start, t.index) : 0;
      Animated.timing(shiftFor(r.id), { toValue: step * m.height, duration: 130, useNativeDriver: false }).start();
    });
    setTarget({ sectionId: t.sectionId, onHeader: t.onHeader, own, lineY: own ? null : lineAt(layout.current, t, m.id) });
  }

  function maybeAutoScroll(touchY) {
    const { top, height } = boxRect.current;
    if (!height) return;
    const direction = touchY < top + EDGE_ZONE ? -1 : touchY > top + height - EDGE_ZONE ? 1 : 0;
    if (direction === 0) return stopAutoScroll();
    if (autoScroll.current) return;
    autoScroll.current = setInterval(() => {
      const next = Math.max(0, scrollY.current + direction * EDGE_SPEED);
      if (next === scrollY.current) return;
      scrollRef.current?.scrollTo({ y: next, animated: false });
      scrollY.current = next;
      overlayY.setValue(meta.current ? meta.current.top + lastDy.current + (next - grantScrollY.current) : 0);
      update();
    }, EDGE_TICK);
  }

  function finish() {
    const m = meta.current;
    armed.current = null;
    granted.current = false;
    stopAutoScroll();
    if (!m) return;
    meta.current = null;
    const t = m.target || { sectionId: m.sectionId, index: m.start, onHeader: false };
    const outcome = carryOutcome(sectionsRef.current, m.id, t, sortByRef.current);

    if (outcome.kind === 'none' || outcome.kind === 'byPrice') {
      Animated.parallel([
        Animated.timing(overlayY, { toValue: m.top, duration: LAND_MS, useNativeDriver: false }),
        Animated.timing(overlayScale, { toValue: 1, duration: LAND_MS, useNativeDriver: false }),
      ]).start(() => {
        reset();
        if (outcome.kind === 'byPrice') onDropRef.current(outcome, m.item);
      });
      Object.values(shifts.current).forEach((v) => Animated.timing(v, { toValue: 0, duration: LAND_MS, useNativeDriver: false }).start());
      return;
    }

    // Inside its own section it flies into the gap; elsewhere it settles
    // where the line is, or sinks into the heading it was let go over.
    let landing = m.top;
    if (outcome.kind === 'reorder') {
      const mine = layout.current.rows.filter((r) => r.sectionId === m.sectionId && r.id !== m.id);
      const first = layout.current.rows.find((r) => r.sectionId === m.sectionId);
      const index = outcome.ids.indexOf(m.id);
      landing = first.top + mine.slice(0, index).reduce((sum, r) => sum + r.height, 0);
    } else if (!t.onHeader) {
      landing = lineAt(layout.current, t, m.id) ?? m.top;
    }
    Animated.parallel([
      Animated.timing(overlayY, { toValue: landing, duration: LAND_MS, useNativeDriver: false }),
      Animated.timing(overlayScale, { toValue: outcome.kind === 'move' && t.onHeader ? 0.9 : 1, duration: LAND_MS, useNativeDriver: false }),
      ...(outcome.kind === 'move' ? [Animated.timing(overlayOpacity, { toValue: 0, duration: LAND_MS + 40, useNativeDriver: false })] : []),
    ]).start(() => {
      pendingReset.current = true;
      Promise.resolve(onDropRef.current(outcome, m.item))
        .then(() => {
          // The new order normally clears the carry in its own commit. If the
          // list looks the same afterwards, that commit never comes: clear it
          // on the next frame rather than leave the copy hanging.
          requestAnimationFrame(() => {
            if (!pendingReset.current) return;
            pendingReset.current = false;
            reset();
          });
        })
        .catch(() => {
          pendingReset.current = false;
          reset();
        });
    });
  }

  function responderFor(id) {
    if (!responders.current[id]) {
      responders.current[id] = PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: () => armed.current === id,
        onMoveShouldSetPanResponderCapture: () => armed.current === id,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          granted.current = true;
          grantScrollY.current = scrollY.current;
          lastDy.current = 0;
        },
        onPanResponderMove: (_, g) => {
          if (!meta.current || !layout.current) return;
          lastDy.current = g.dy;
          overlayY.setValue(meta.current.top + g.dy + (scrollY.current - grantScrollY.current));
          update();
          maybeAutoScroll(g.moveY);
        },
        onPanResponderRelease: () => finish(),
        onPanResponderTerminate: () => finish(),
      });
    }
    return responders.current[id];
  }

  async function pickUp(item, sectionId) {
    if (meta.current || armed.current) return;
    const id = String(item._id);
    armed.current = id;
    tapLight();
    onPickUp?.();
    boxRef.current?.measureInWindow((x, y, w, h) => {
      boxRect.current = { top: y, height: h };
    });
    const measured = await measureAll();
    if (armed.current !== id) return; // let go before the measuring came back
    const row = measured.rows.find((r) => r.id === id);
    if (!row) {
      armed.current = null;
      return;
    }
    layout.current = measured;
    const mine = measured.rows.filter((r) => r.sectionId === sectionId);
    meta.current = { id, item, sectionId, top: row.top, height: row.height, start: mine.findIndex((r) => r.id === id), target: null };
    overlayY.setValue(row.top);
    overlayScale.setValue(1);
    overlayOpacity.setValue(1);
    Animated.spring(overlayScale, { toValue: LIFT, useNativeDriver: false, friction: 8, tension: 90 }).start();
    setCarried({ item, x: row.x, width: row.width, height: row.height });
  }

  // Let go without moving: put it back.
  function letGo() {
    if (!armed.current || granted.current) return;
    armed.current = null;
    if (!meta.current) return;
    const m = meta.current;
    meta.current = null;
    Animated.timing(overlayScale, { toValue: 1, duration: LAND_MS, useNativeDriver: false }).start(() => {
      reset();
    });
  }

  function rowProps(id) {
    return {
      ...responderFor(String(id)).panHandlers,
      ref: (r) => {
        rowRefs.current[id] = r;
      },
      collapsable: false,
      style: {
        transform: [{ translateY: shiftFor(String(id)) }],
        opacity: carried && String(carried.item._id) === String(id) ? 0 : 1,
      },
    };
  }

  function headProps(sectionId) {
    return {
      ref: (r) => {
        headRefs.current[sectionId] = r;
      },
      collapsable: false,
    };
  }

  return {
    carried,
    target,
    pickUp,
    letGo,
    rowProps,
    headProps,
    overlay: carried
      ? {
          left: carried.x,
          width: carried.width,
          style: { transform: [{ translateY: overlayY }, { scale: overlayScale }], opacity: overlayOpacity },
        }
      : null,
    contentProps: { ref: contentRef, collapsable: false },
    boxProps: { ref: boxRef, collapsable: false },
    scrollProps: {
      ref: scrollRef,
      onScroll: (e) => {
        scrollY.current = e.nativeEvent.contentOffset.y;
      },
      scrollEventThrottle: 16,
      scrollEnabled: !carried,
    },
  };
}
