// Somebody asked to come in, came, left, was removed or became the owner, in
// words: `title` about the person, `by` for whoever decided it, if anybody
// did. A kind this version does not know is only the person's name.
const SAYS = {
  asked: { title: 'member.asked' },
  joined: { title: 'member.joined', by: 'member.by.joined' },
  declined: { title: 'member.declined', by: 'member.by.declined' },
  left: { title: 'member.left' },
  removed: { title: 'member.left', by: 'member.by.removed' },
  owner: { title: 'member.owner', by: 'member.by.owner' },
};

export function memberLine(log, t) {
  const { change, name } = log.details || {};
  const who = name || log.userName || '';
  const says = SAYS[change];
  return {
    who,
    title: says ? t(says.title, { name: who }) : who,
    by: says?.by ? t(says.by, { name: log.userName }) : '',
  };
}
