import { memo } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Money from '../AmountText';
import CategoryTile from '../category/CategoryTile';
import { Initial, tint } from '../money/parts';
import { memberLine } from '../../utils/memberNews';
import { space, radius, type, font, tabular } from '../../theme/scale';

// One record in a feed — the bell's list and the activity log — in Money's
// row style: the record's tile with the person's initial on its corner, what
// it is and the line under it, the amount, and a chevron when a tap opens it.

export const LIST_COLOR = '#06B6D4';
export const PLAN_COLOR = '#3DBE9B';
const PLAN_INK = '#4F46E5';

// What each kind of record is called in the bell's own words.
const KNOWN = new Set(['expense', 'income', 'savings', 'event', 'wishlistItem']);

const AUTH_ICONS = { login: 'log-in-outline', logout: 'log-out-outline', create: 'person-add-outline', update: 'key-outline' };

function detailsOf(log) {
  const d = log.details || {};
  return log.action === 'update' && d.after && typeof d.after === 'object' ? { ...d, ...d.after } : d;
}

function isPurchaseFlip(log) {
  const d = log.details || {};
  return log.entityType === 'wishlistItem' && log.action === 'update' && d.before && d.after && d.before.purchased !== d.after.purchased;
}

// What one entry says: tile, title, the line under it, and the amount.
export function describe(log, { t, theme, gold, categories, scopeOf }) {
  const d = detailsOf(log);
  const known = KNOWN.has(log.entityType);
  const kind = !known
    ? ''
    : isPurchaseFlip(log)
    ? t(`notif.kind.wishlistItem.${d.purchased ? 'bought' : 'unbought'}`)
    : t(`notif.kind.${log.entityType}.${log.action}`);
  const out = { kind, title: '', amount: null, currency: d.currency, prefix: '', color: theme.text };
  switch (log.entityType) {
    case 'expense':
      out.tile = { category: d.category, categories: categories.expense };
      out.title = d.description || d.category || kind;
      out.amount = d.amount;
      out.prefix = '−';
      break;
    case 'income':
      out.tile = { icon: 'arrow-down', color: theme.success };
      out.title = d.description || t('finance.incomeEntry');
      out.amount = d.amount;
      out.prefix = '+';
      out.color = theme.success;
      break;
    case 'savings': {
      const withdrawal = d.direction === 'withdrawal';
      out.tile = { icon: withdrawal ? 'arrow-up' : 'arrow-down', color: withdrawal ? theme.textSecondary : gold };
      out.title = d.description || t(withdrawal ? 'jar.withdrawKind' : 'jar.depositKind');
      out.amount = d.amount;
      out.prefix = withdrawal ? '−' : '+';
      out.color = withdrawal ? theme.textSecondary : gold;
      break;
    }
    case 'event':
      out.tile = d.type ? { category: d.type, categories: categories.event } : { icon: 'calendar-outline', color: PLAN_COLOR };
      out.title = d.title || kind;
      break;
    case 'wishlistItem':
      out.tile = { icon: d.purchased ? 'checkmark-done' : 'list', color: LIST_COLOR };
      out.title = d.title || kind;
      out.folder = log.details?.folder || null;
      break;
    case 'category': {
      const scope = log.details?.scope || (scopeOf && log.entityId ? scopeOf(log.entityId) : null);
      const color = scope === 'expense' ? gold : scope === 'event' ? PLAN_INK : scope === 'wishlist' || scope === 'todo' ? LIST_COLOR : theme.textSecondary;
      const list = scope === 'wishlist' || scope === 'todo';
      out.tile = { icon: list ? 'list-outline' : 'pricetag-outline', color };
      out.kind = t(`activity.kind.${list ? 'list' : 'category'}.${log.action}`);
      out.title = log.details?.name || (typeof log.details?.after === 'string' ? log.details.after : '') || out.kind;
      if (log.action === 'update' && typeof log.details?.before === 'string') out.was = log.details.before;
      break;
    }
    case 'member': {
      const { who, title, by } = memberLine(log, t);
      out.tile = { person: who };
      out.title = title;
      out.kind = by;
      break;
    }
    case 'auth':
      out.tile = { icon: AUTH_ICONS[log.action] || 'person-outline', color: theme.textSecondary };
      out.title = t(`activity.kind.auth.${log.action}`);
      out.kind = '';
      break;
    case 'pushToken':
      out.tile = { icon: log.action === 'delete' ? 'notifications-off-outline' : 'notifications-outline', color: theme.textSecondary };
      out.title = t(`activity.kind.pushToken.${log.action === 'delete' ? 'delete' : 'create'}`);
      out.kind = '';
      break;
    default:
      out.tile = { icon: 'ellipse-outline', color: theme.textSecondary };
      out.kind = t('activity.kind.other');
      out.title = out.kind;
  }
  if (log.action === 'delete') {
    out.color = theme.textSecondary;
  }
  return out;
}

export function Tile({ tile, person, personColor, theme, styles, stacked = false }) {
  // News of a person: they are the tile, and who decided it is in words.
  if (tile.person) {
    return (
      <View style={styles.tileWrap}>
        <Initial name={tile.person} color={personColor(tile.person)} size={38} />
      </View>
    );
  }
  let inner;
  if (tile.category) {
    inner = <CategoryTile name={tile.category} categories={tile.categories} size={38} />;
  } else {
    inner = (
      <View style={[styles.tile, { backgroundColor: tint(tile.color, 0.16) }]}>
        <Ionicons name={tile.icon} size={18} color={tile.color} />
      </View>
    );
  }
  return (
    <View style={styles.tileWrap}>
      {stacked ? <View style={[styles.stackBehind, { borderColor: theme.surface, backgroundColor: theme.isDark ? '#26312C' : '#E6ECE9' }]} /> : null}
      {inner}
      <View style={styles.badge}>
        <Initial name={person} color={personColor(person)} size={18} ring={theme.surface} />
      </View>
    </View>
  );
}

export const FeedRow = memo(function FeedRow({ row, info, sub, openable, unread, first, last, child, onPress, styles, theme, personColor, trailing }) {
  // A person who left is logged as a deletion, but is not a crossed-out record.
  const deleted = row.action === 'delete' && row.entityType !== 'member';
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        styles.row,
        first && styles.first,
        last && styles.last,
        !first && styles.divided,
        child && styles.child,
        unread && styles.unread,
        pressed && { opacity: 0.6 },
      ]}
    >
      {unread ? <View style={styles.dot} /> : null}
      <Tile tile={info.tile} person={row.userName} personColor={personColor} theme={theme} styles={styles} stacked={row.logs?.length > 1} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.title, deleted && styles.struck]} numberOfLines={1}>
          {info.title}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {info.amount != null ? (
        <Money
          value={info.amount}
          currency={info.currency}
          prefix={info.prefix}
          style={[styles.amount, { color: info.color }, deleted && styles.struck]}
          numberOfLines={1}
        />
      ) : null}
      {trailing || (openable ? <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} /> : <View style={{ width: 16 }} />)}
    </Pressable>
  );
});


export function createFeedStyles(theme) {
  return {
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm + 4,
      minHeight: 62,
      paddingVertical: space.sm,
      paddingLeft: space.sm + 6,
      paddingRight: space.sm + 2,
      backgroundColor: theme.surface,
      borderLeftWidth: theme.isDark ? 1 : 0,
      borderRightWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
    },
    first: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, borderTopWidth: theme.isDark ? 1 : 0 },
    last: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card, borderBottomWidth: theme.isDark ? 1 : 0 },
    divided: { borderTopWidth: 1, borderTopColor: theme.isDark ? theme.border : theme.background },
    child: { paddingLeft: space.lg + 10, backgroundColor: theme.isDark ? '#141C19' : '#F6F8F7' },
    unread: { backgroundColor: theme.isDark ? '#17251F' : '#EEF6F2' },
    dot: { position: 'absolute', left: 5, top: '50%', marginTop: -3, width: 6, height: 6, borderRadius: 3, backgroundColor: theme.primary },

    tileWrap: { width: 40, height: 40, justifyContent: 'center' },
    tile: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    stackBehind: { position: 'absolute', left: 5, top: -4, width: 34, height: 34, borderRadius: 11, borderWidth: 1 },
    badge: { position: 'absolute', right: -5, bottom: -5 },

    title: { ...type.bodyStrong, color: theme.text },
    struck: { textDecorationLine: 'line-through', color: theme.textSecondary },
    sub: { ...type.secondary, fontSize: 12, color: theme.textSecondary, marginTop: 2 },
    amount: { fontFamily: font.display, fontSize: 16, lineHeight: 20, ...tabular, maxWidth: 130 },
  };
}
