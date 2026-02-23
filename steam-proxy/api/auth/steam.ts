// api/auth/steam.ts - Steam OpenID login & callback handler
import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';

export default async function handler(req: VercelRequest, res: VercelResponse) {
    const { mode } = req.query;

    if (mode === 'login') {
        // Redirect to Steam OpenID login page
        const nonce = crypto.randomBytes(16).toString('hex');
        const returnTo = `https://${req.headers.host}/api/auth/steam/callback?nonce=${nonce}`;

        const steamLoginUrl = `https://steamcommunity.com/openid/login?` +
            `openid.mode=checkid_setup&` +
            `openid.ns=http://specs.openid.net/auth/2.0&` +
            `openid.identity=http://specs.openid.net/auth/2.0/identifier_select&` +
            `openid.claimed_id=http://specs.openid.net/auth/2.0/identifier_select&` +
            `openid.return_to=${encodeURIComponent(returnTo)}&` +
            `openid.realm=${encodeURIComponent(`https://${req.headers.host}`)}`;

        res.redirect(302, steamLoginUrl);
        return;
    }

    if (mode === 'callback') {
        // Steam callback - extract Steam ID from claimed_id
        const { 'openid.claimed_id': claimedId } = req.query;

        if (!claimedId) {
            return res.status(400).json({ error: 'Invalid Steam callback - no claimed ID' });
        }

        const steamId = (claimedId as string).split('/').pop()!;

        // Redirect back to your frontend with steamId in query (for now)
        const frontendUrl = 'http://localhost:5173'; // Change to your deployed frontend URL later
        const redirectUrl = `${frontendUrl}/#server-profile?steamId=${steamId}`;

        res.redirect(302, redirectUrl);
        return;
    }

    res.status(400).json({ error: 'Invalid mode. Use ?mode=login or ?mode=callback' });
}