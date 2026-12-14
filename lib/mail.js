// Sending email from the site's edge functions.
// Uses Resend (RESEND_API_KEY, optional MAIL_FROM) or a Cloudflare Email Routing
// send_email binding named SEND_EMAIL. Plain text only; headers are single-line.
export const INBOX = 'hello@webdesks.app';
export const oneLine = (v, max) => String(v == null ? '' : v).replace(/[\r\n\t\u2028\u2029]+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
export const mailConfigured = env => !!(env.RESEND_API_KEY || env.SEND_EMAIL);
export const mailVia = env => (env.RESEND_API_KEY ? 'Resend' : env.SEND_EMAIL ? 'Cloudflare Email' : '');
export const mailFrom = env => env.MAIL_FROM || 'WebDesks <noreply@webdesks.app>';
const EMAIL = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/;

// → { ok, error } — never throws.
export async function sendMail(env, { to, subject, text, replyTo }) {
    to = oneLine(to, 254); replyTo = replyTo ? oneLine(replyTo, 254) : '';
    if (!EMAIL.test(to) || (replyTo && !EMAIL.test(replyTo))) return { ok: false, error: 'bad address' };
    subject = oneLine(subject, 180);
    text = String(text || '').slice(0, 10000);
    try {
        if (env.RESEND_API_KEY) {
            const res = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ from: mailFrom(env), to: [to], ...(replyTo ? { reply_to: replyTo } : {}), subject, text }),
                signal: AbortSignal.timeout(8000)
            });
            if (res.ok) return { ok: true };
            const j = await res.json().catch(() => null);
            return { ok: false, error: oneLine(`Resend ${res.status}${j && j.message ? ': ' + j.message : ''}`, 280) };
        }
        if (env.SEND_EMAIL) {
            const { EmailMessage } = await import('cloudflare:email');
            const from = env.MAIL_FROM_ADDRESS || 'noreply@webdesks.app';
            const raw = [`From: WebDesks <${from}>`, `To: ${to}`, ...(replyTo ? [`Reply-To: ${replyTo}`] : []), `Subject: ${subject}`,
                `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@webdesks.app>`, 'MIME-Version: 1.0',
                'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit', '', text].join('\r\n');
            await env.SEND_EMAIL.send(new EmailMessage(from, to, raw));
            return { ok: true };
        }
        return { ok: false, error: 'email not configured' };
    } catch (e) {
        return { ok: false, error: oneLine(e && e.message ? e.message : 'send failed', 280) };
    }
}

// Fixed-text confirmations: nothing the sender typed is echoed back, so the
// form can't be used to send other people arbitrary content.
export function ackMail(kind) {
    if (kind === 'trade_access') return {
        subject: 'Your WebDesks Trade request is in',
        text: 'Hi,\n\nThanks for asking about WebDesks Trade — good news: it’s now open to everyone, no invite or access code needed.\n\nOpen it at https://webdesks.app/trade/app/ — the basic terminal works right away. For every tool (journal, alerts, labs…), create a free WebDesks account with this email at https://webdesks.app/login?mode=signup.\n\nIf you didn’t request this, you can ignore this email.\n\n— WebDesks\nhttps://webdesks.app'
    };
    return {
        subject: 'We got your message — WebDesks',
        text: 'Hi,\n\nThanks for contacting WebDesks — this is a quick note to say your message arrived. We usually reply within 2 business days; just reply to this email if you want to add anything.\n\nIf you didn’t send a message, you can ignore this email.\n\n— WebDesks\nhttps://webdesks.app'
    };
}
