import { dayOf } from './money';
import { jarKeyOf } from './jars';

// Opens what a notification is about, in the tab it lives in — the same
// screen a tap on it there would open. Used by the bell's list and by a tap
// on a push.
//
// Everything it touches comes in through `deps`, so it can be tested without
// a navigator: { get, navigate, toast, switchTo, t, households, activeId,
// viewerId, refreshHouseholds, findList }. `toast(message, kind)`: kind 'ok' for news, anything else for a
// problem.
//
// `initial: false` keeps the tab's own first screen under the one opened, so
// the back arrow lands in Money, the calendar or the lists rather than
// nowhere.
//
// Returns what happened: 'opened' | 'gone' | 'offline' | 'not-member' |
// 'nothing'.

function into(tab, screen, params) {
  return ['Tabs', { screen: tab, params: { screen, initial: false, params } }];
}

const MAX_ITEMS = 20;

export async function openNotificationTarget(target, deps) {
  const { get, navigate, toast, t } = deps;
  if (target?.entityType === 'twoStep') {
    navigate('Settings', { screen: 'TwoStep', initial: false });
    return 'opened';
  }
  if (!target || !target.ids?.length) return 'nothing';

  if (target.household && String(target.household) !== String(deps.activeId)) {
    const find = (list) => (list || []).find((h) => String(h.id) === String(target.household));
    let household = find(deps.households);
    // Perhaps they were let in a moment ago, and this phone has yet to hear.
    if (!household && deps.refreshHouseholds) {
      const fresh = await deps.refreshHouseholds();
      if (!fresh) {
        toast(t('notif.offline'));
        return 'offline';
      }
      household = find(fresh);
    }
    if (!household) {
      toast(t('notif.notMember'));
      return 'not-member';
    }
    await deps.switchTo(household.id);
    toast(t('notif.switched', { name: household.name }), 'ok');
  }

  try {
    const [id] = target.ids;
    switch (target.entityType) {
      case 'expense': {
        const { expense } = (await get(`/expenses/${id}`)).data;
        navigate(...into('Finances', 'ExpenseForm', { date: dayOf(expense), expense }));
        return 'opened';
      }
      case 'income': {
        const { entry } = (await get(`/income/${id}`)).data;
        navigate(...into('Finances', 'IncomeForm', { entry }));
        return 'opened';
      }
      case 'savings': {
        const { entry } = (await get(`/savings/${id}`)).data;
        navigate(...into('Finances', 'Jar', { key: jarKeyOf(entry), currency: entry.currency }));
        return 'opened';
      }
      case 'event': {
        const { event } = (await get(`/events/${id}`)).data;
        navigate(...into('Calendar', 'EventForm', { date: String(event.date).slice(0, 10), eventId: event._id }));
        return 'opened';
      }
      case 'wishlistItem': {
        // Several items from one go: open the list of the first one still
        // there, and light every one of them that is in it.
        const ids = target.ids.slice(0, MAX_ITEMS);
        const read = await Promise.all(
          ids.map((itemId) =>
            get(`/wishlist/items/${itemId}`).then(
              (res) => res.data.item,
              (err) => {
                if (err?.response?.status === 404) return null;
                throw err;
              }
            )
          )
        );
        const items = read.filter(Boolean);
        const where = items.length ? deps.findList(items[0].category) : null;
        if (!where) {
          toast(t('notif.gone.wishlistItem'));
          return 'gone';
        }
        const same = items.filter((i) => {
          const w = deps.findList(i.category);
          return w && String(w.list._id) === String(where.list._id);
        });
        navigate(
          ...into('Wishlist', 'WishlistFolder', {
            folder: where.list,
            sectionId: where.sectionId ?? null,
            highlight: same.map((i) => String(i._id)),
          })
        );
        return 'opened';
      }
      case 'member': {
        // Your own request, approved: into the household itself.
        if (target.change === 'joined' && String(id) === String(deps.viewerId)) {
          navigate('Tabs', { screen: 'Home' });
          return 'opened';
        }
        // `asked` is a new value on every tap, so that the screen looks for
        // the request again if it is already open.
        navigate('Settings', { screen: 'Household', initial: false, params: { asked: target.change === 'asked' ? Date.now() : undefined } });
        return 'opened';
      }
      default:
        return 'nothing';
    }
  } catch (err) {
    if (err?.response?.status === 404) {
      toast(t(`notif.gone.${target.entityType}`));
      return 'gone';
    }
    toast(t('notif.offline'));
    return 'offline';
  }
}
