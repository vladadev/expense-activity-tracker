const nodemailer = require('nodemailer');

// Outgoing email, for now only the password-reset code.
//
// Any SMTP service works: Gmail with an app password, Brevo, Resend. Which one
// is a decision about cost and the sender address, not about code, so the
// whole choice lives in four environment variables:
//   SMTP_HOST, SMTP_PORT (465 or 587), SMTP_USER, SMTP_PASS, and MAIL_FROM.
//
// Under NODE_ENV=test nothing is sent: mails land in `outbox`, where the tests
// read the code back.
const outbox = [];
let transport = null;

function isConfigured() {
  if (process.env.NODE_ENV === 'test') return true;
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT) || 465;
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transport;
}

async function sendMail({ to, subject, text }) {
  if (process.env.NODE_ENV === 'test') {
    outbox.push({ to, subject, text });
    return;
  }
  await getTransport().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
  });
}

module.exports = { sendMail, isConfigured, outbox };
