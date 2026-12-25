// Finds out which address on Render is the caller's.
//
// `trust proxy` says how many machines stand in front of the server, and the
// sources disagree about how many there are. Too few, and every phone looks
// like the same proxy and shares one limit; too many, and a caller can write
// any address it likes. So it is measured, before a limit is built on it:
// positions in the chain only, never an address.
//
// Temporary: to be removed with the change that sets it right.
function describeHops(headers, ip) {
  const chain = String(headers['x-forwarded-for'] || '')
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean);
  const place = (address) => {
    if (!address) return 'absent';
    const at = chain.lastIndexOf(address);
    return at < 0 ? 'not in it' : `${at + 1} of ${chain.length}`;
  };
  return `chain of ${chain.length}, req.ip is ${place(ip)}, cf-connecting-ip is ${place(headers['cf-connecting-ip'])}`;
}

function hopCheck(log = console.log, times = 20) {
  let left = times;
  return (req, res, next) => {
    if (left > 0) {
      left -= 1;
      log(`Proxy check: ${describeHops(req.headers, req.ip)}`);
    }
    next();
  };
}

module.exports = { describeHops, hopCheck };
