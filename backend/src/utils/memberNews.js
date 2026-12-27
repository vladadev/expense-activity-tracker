// What people are told when somebody asks to come in, comes in, leaves, is
// removed, or becomes the owner: a line in the household's history, and a push.
//
// The email goes only into the push and the screen where the request is
// answered. A name can be anybody's; the address is how you tell who it is.
// It is not written into the history, which is kept for a year.
const { logAction } = require('./audit');
const { sendToMembers, sendToPeople } = require('./actionPush');
const { activeMembers, ownerOf } = require('./household');
const { tell } = require('./mails');
const User = require('../models/User');

const ACTION = { asked: 'create', joined: 'create', declined: 'update', owner: 'update', left: 'delete', removed: 'delete' };

function write(change, { actor, household, person }) {
  return logAction({
    userId: actor._id,
    userName: actor.name,
    householdId: household._id,
    action: ACTION[change],
    entityType: 'member',
    entityId: String(person._id),
    details: { change, name: person.name },
  });
}

const dataFor = (household, change, person) => ({
  entityType: 'member',
  entityId: String(person._id),
  household: String(household._id),
  action: change,
});

function quietly(...pushes) {
  Promise.all(pushes).catch((err) => console.error('Failed to send a member push:', err.message));
}

// Every `actor` and `person` is { _id, name }; for a request, with the email.
// Serbian copy, as every other push.
const news = {
  async asked({ household, person }) {
    quietly(
      sendToMembers(household._id, [person._id], `${person.name} traži da uđe`, `${household.name} · ${person.email}`, dataFor(household, 'asked', person))
    );
    await write('asked', { actor: person, household, person });
  },
  async joined({ household, actor, person }) {
    const data = dataFor(household, 'joined', person);
    quietly(
      sendToMembers(household._id, [actor._id, person._id], `Novi član: ${person.name}`, household.name, data),
      sendToPeople([String(person._id)], 'Zahtev je odobren', `Sada si član: ${household.name}`, data)
    );
    // By mail as well, because whoever holds the owner's phone sees the push.
    const owner = await User.findById(ownerOf(household, await activeMembers(household._id))).select('name email lang').lean();
    if (owner) tell(owner, 'newMember', { household: household.name, member: person.name, approvedBy: actor.name });
    await write('joined', { actor, household, person });
  },
  async declined({ household, actor, person }) {
    await write('declined', { actor, household, person });
  },
  async left({ household, person }) {
    quietly(sendToMembers(household._id, [person._id], `${person.name} više nije član`, household.name, dataFor(household, 'left', person)));
    await write('left', { actor: person, household, person });
  },
  async removed({ household, actor, person }) {
    const data = dataFor(household, 'removed', person);
    quietly(
      sendToMembers(household._id, [actor._id], `${person.name} više nije član`, `${household.name} · uklanja ${actor.name}`, data),
      // No household for the phone to open: they are not in it any more.
      sendToPeople([String(person._id)], 'Više nisi član domaćinstva', household.name, { entityType: 'member', action: 'removed' })
    );
    await write('removed', { actor, household, person });
  },
  async owner({ household, actor, person }) {
    quietly(sendToMembers(household._id, [actor._id], `Novi vlasnik: ${person.name}`, household.name, dataFor(household, 'owner', person)));
    await write('owner', { actor, household, person });
  },
};

module.exports = news;
