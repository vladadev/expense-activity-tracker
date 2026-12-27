// Every mail the server sends, in the words of the person it goes to.
//
// Plain text and no links: a mail that asks for a tap on a link teaches people
// to fall for one that did not come from here.
const mailer = require('./mailer');
const { inBackground } = require('./background');

const SR = {
  reset: ({ name, code }) => ({
    subject: 'Kod za novu lozinku',
    text:
      `Zdravo ${name},\n\n` +
      `Tvoj kod za novu lozinku je: ${code}\n\n` +
      'Važi 15 minuta. Unesi ga u aplikaciju, na ekranu za novu lozinku.\n\n' +
      'Ako ovo nisi ti, samo ignoriši ovaj mejl. Tvoja lozinka se ne menja.',
  }),
  signup: ({ code }) => ({
    subject: 'Tvoj kod za Pond Keep',
    text:
      'Zdravo,\n\n' +
      `Tvoj kod za nov nalog je: ${code}\n\n` +
      'Važi 15 minuta. Unesi ga u aplikaciju, na ekranu gde praviš nalog.\n\n' +
      'Ako ovo nisi ti, samo ignoriši ovaj mejl. Bez koda se nalog ne pravi.',
  }),
  haveAccount: ({ name }) => ({
    subject: 'Već imaš nalog',
    text:
      `Zdravo ${name},\n\n` +
      'Upravo je zatražen nov Pond Keep nalog sa ovom email adresom, a ti ga već imaš.\n\n' +
      'Ako si to ti, u aplikaciji izaberi „Već imam nalog”. Ako ne znaš lozinku, tamo je i „Zaboravljena lozinka”.\n\n' +
      'Ako nisi ti, ne moraš ništa da radiš. Na tvom nalogu se ništa ne menja.',
  }),
  signIn: ({ name, device }) => ({
    subject: 'Nova prijava na tvoj nalog',
    text:
      `Zdravo ${name},\n\n` +
      `Na tvoj Pond Keep nalog se upravo prijavio ${device ? `uređaj: ${device}` : 'nepoznat uređaj.'}\n\n` +
      'Ako si to ti, ne moraš ništa da radiš.\n\n' +
      'Ako nisi ti, neko zna tvoju lozinku. Odmah je promeni u aplikaciji: Podešavanja → Promeni lozinku. ' +
      'Time se odjavljuju svi drugi uređaji.',
  }),
  newPassword: ({ name }) => ({
    subject: 'Lozinka je promenjena',
    text:
      `Zdravo ${name},\n\n` +
      'Lozinka za tvoj Pond Keep nalog je upravo promenjena. Svi drugi uređaji su odjavljeni.\n\n' +
      'Ako si to ti, ne moraš ništa da radiš.\n\n' +
      'Ako nisi ti, na ekranu za prijavu odmah izaberi „Zaboravljena lozinka” i postavi novu.',
  }),
  newMember: ({ name, household, member, approvedBy }) => ({
    subject: 'Novi član domaćinstva',
    text:
      `Zdravo ${name},\n\n` +
      `U domaćinstvu „${household}” je novi član: ${member}\n` +
      `Zahtev je odobren sa naloga: ${approvedBy}\n\n` +
      'Novi član vidi sve što je u domaćinstvu upisano, i od ranije.\n\n' +
      'Ako ovo ne treba da bude tako, u aplikaciji otvori „Moje domaćinstvo” i ukloni ga.',
  }),
};

const EN = {
  reset: ({ name, code }) => ({
    subject: 'Your code for a new password',
    text:
      `Hi ${name},\n\n` +
      `Your code for a new password is: ${code}\n\n` +
      'It is good for 15 minutes. Type it into the app, on the screen for a new password.\n\n' +
      'If this was not you, ignore this email. Your password stays as it is.',
  }),
  signup: ({ code }) => ({
    subject: 'Your code for Pond Keep',
    text:
      'Hi,\n\n' +
      `Your code for a new account is: ${code}\n\n` +
      'It is good for 15 minutes. Type it into the app, on the screen where you are signing up.\n\n' +
      'If this was not you, ignore this email. Without the code no account is made.',
  }),
  haveAccount: ({ name }) => ({
    subject: 'You already have an account',
    text:
      `Hi ${name},\n\n` +
      'Somebody just asked for a new Pond Keep account with this email address, and you already have one.\n\n' +
      'If it was you, choose "I already have an account" in the app. If you do not know the password, "Forgot your password?" is there too.\n\n' +
      'If it was not you, there is nothing to do. Nothing changes on your account.',
  }),
  signIn: ({ name, device }) => ({
    subject: 'New sign-in to your account',
    text:
      `Hi ${name},\n\n` +
      `Your Pond Keep account was just signed in to on ${device ? `this device: ${device}` : 'an unknown device.'}\n\n` +
      'If it was you, there is nothing to do.\n\n' +
      'If it was not you, somebody knows your password. Change it in the app right away: Settings → Change password. ' +
      'That signs out every other device.',
  }),
  newPassword: ({ name }) => ({
    subject: 'Your password was changed',
    text:
      `Hi ${name},\n\n` +
      'The password of your Pond Keep account was just changed. Every other device was signed out.\n\n' +
      'If it was you, there is nothing to do.\n\n' +
      'If it was not you, choose "Forgot your password?" on the sign-in screen right away and set a new one.',
  }),
  newMember: ({ name, household, member, approvedBy }) => ({
    subject: 'A new member in your household',
    text:
      `Hi ${name},\n\n` +
      `There is a new member in "${household}": ${member}\n` +
      `Approved from the account of: ${approvedBy}\n\n` +
      'A new member sees everything recorded in the household, from before as well.\n\n' +
      'If this is not right, open "My household" in the app and remove them.',
  }),
};

async function mail(what, { to, lang, ...about }) {
  try {
    await mailer.sendMail({ to, ...(lang === 'en' ? EN : SR)[what](about) });
  } catch (err) {
    // What the mail server says often repeats the address.
    throw new Error(`Mail "${what}" was not sent: ${err.responseCode || err.code || 'no reason given'}`);
  }
}

// To let somebody know of what has already happened: it waits for nothing.
const tell = (user, what, about) =>
  inBackground('Mailing a warning', () => mail(what, { to: user.email, lang: user.lang, name: user.name, ...about }));

module.exports = { mail, tell };
