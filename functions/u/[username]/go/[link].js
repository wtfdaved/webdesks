// webdesks.app/u/<username>/go/<link id> — counts a link click for the
// member's private insights, then redirects to that link.
import { linkRedirect } from '../../../../lib/public-desk-page.js';

export async function onRequestGet({ request, env, params }) {
    return linkRedirect({ request, env, username: params.username, link: params.link });
}
