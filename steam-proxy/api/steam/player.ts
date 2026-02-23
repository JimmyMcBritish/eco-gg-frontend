import type { VercelRequest, VercelResponse } from '@vercel/node';
import axios from 'axios';

export default async function handler(req: VercelRequest, res: VercelResponse) {
    const { steamId } = req.query;

    if (!steamId || typeof steamId !== 'string' || !/^\d{17}$/.test(steamId as string)) {
        return res.status(400).json({ error: 'Invalid or missing Steam ID' });
    }

    const apiKey = process.env.STEAM_API_KEY;

    if (!apiKey) {
        return res.status(500).json({ error: 'Server configuration error' });
    }

    try {
        const url = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${apiKey}&steamids=${steamId}`;
        const response = await axios.get(url, { timeout: 10000 });
        res.status(200).json(response.data);
    } catch (error: any) {
        console.error('Steam player error:', error.message);
        res.status(500).json({ error: 'Failed to fetch player data' });
    }
}