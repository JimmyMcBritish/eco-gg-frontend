// App.tsx - Premium Polish Update + Full Steam OAuth Alpha + Logout & Top 5 Games
import { useState, useEffect, useMemo } from 'react';
import './App.css';
import { formatDistanceToNow } from 'date-fns';
import axios from 'axios';
import { supabase } from './supabaseClient';
import { useLocation } from 'react-router-dom';
import ecoLogo from './assets/ecogg-128.png';
import { SignedIn, SignedOut, SignIn } from '@clerk/clerk-react';

type Blade =
    | 'auth'
    | 'server-info'
    | 'community-hub'
    | 'server-schedule'
    | 'server-profile'
    | 'server-settings'
    | 'store-page';

interface SteamPlayer {
    steamid: string;
    personaname: string;
    profileurl: string;
    avatarfull: string;
    personastate: number;
    realname?: string;
    loccountrycode?: string;
    communityvisibilitystate: number;
}

interface SteamGame {
    appid: number;
    name: string;
    playtime_forever: number;
    playtime_2weeks?: number;
}

function clamp(n: number, min: number, max: number) {
    return Math.max(min, Math.min(max, n));
}

function hsvToRgb(h: number, s: number, v: number) {
    const sat = clamp(s, 0, 100) / 100;
    const val = clamp(v, 0, 100) / 100;
    const hue = ((h % 360) + 360) % 360;

    const c = val * sat;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = val - c;

    let r1 = 0, g1 = 0, b1 = 0;
    if (hue < 60) [r1, g1, b1] = [c, x, 0];
    else if (hue < 120) [r1, g1, b1] = [x, c, 0];
    else if (hue < 180) [r1, g1, b1] = [0, c, x];
    else if (hue < 240) [r1, g1, b1] = [0, x, c];
    else if (hue < 300) [r1, g1, b1] = [x, 0, c];
    else[r1, g1, b1] = [c, 0, x];

    return {
        r: Math.round((r1 + m) * 255),
        g: Math.round((g1 + m) * 255),
        b: Math.round((b1 + m) * 255),
    };
}

function rgbToHex(r: number, g: number, b: number) {
    return `#${[r, g, b].map(x => x.toString(16).padStart(2, '0')).join('')}`;
}

function autoTextColor(r: number, g: number, b: number) {
    const srgb = [r, g, b].map(v => v / 255);
    const lin = srgb.map(c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const L = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    return L > 0.45 ? '#000000' : '#ffffff';
}

const statusMap: Record<number, string> = {
    0: 'Offline',
    1: 'Online',
    2: 'Busy',
    3: 'Away',
    4: 'Snooze',
    5: 'Looking to trade',
    6: 'Looking to play',
};

function App() {
    const location = useLocation();

    const bladeOrder: Blade[] = [
        'auth',
        'server-info',
        'community-hub',
        'server-schedule',
        'server-profile',
        'server-settings',
        'store-page',
    ];

    const [activeBlade, setActiveBlade] = useState<Blade>('auth');
    const [prevBlade, setPrevBlade] = useState<Blade | null>(null);
    const [activeChannel, setActiveChannel] = useState<string>('general');
    const [activeSettingsTab, setActiveSettingsTab] = useState<string>('overview');

    const [user, setUser] = useState<any>(null);
    const [steamId, setSteamId] = useState<string | null>(null);

    const [members, setMembers] = useState<any[]>([]);
    const [loadingMembers, setLoadingMembers] = useState(true);

    const [steamProfile, setSteamProfile] = useState<SteamPlayer | null>(null);
    const [ownedGames, setOwnedGames] = useState<SteamGame[]>([]);
    const [loadingSteam, setLoadingSteam] = useState(true);
    const [steamError, setSteamError] = useState<string | null>(null);

    const [hue, setHue] = useState(130);
    const [saturation, setSaturation] = useState(80);
    const [value, setValue] = useState(70);

    const [messages, setMessages] = useState<any[]>([]);
    const [draft, setDraft] = useState('');
    const [isTyping, setIsTyping] = useState(false);

    const [server, setServer] = useState<{ name: string } | null>(null);

    const [modSettings, setModSettings] = useState({
        autoMod: true,
        profanityFilter: true,
        blockLinks: false,
    });
    const [bannedUsers, setBannedUsers] = useState<string[]>([]);

    const [newServerName, setNewServerName] = useState('');
    const [newServerDesc, setNewServerDesc] = useState('');

    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const steamIdFromUrl = params.get('steamId');
        if (steamIdFromUrl && !steamId) {
            setSteamId(steamIdFromUrl);
            // Clean the URL so it looks nice
            window.history.replaceState({}, '', location.pathname);
        }
    }, [location.search, steamId]);

    useEffect(() => {
        supabase.auth.getSession().then(({ data: { session } }) => {
            setUser(session?.user ?? null);
            if (session?.user) {
                supabase
                    .from('profiles')
                    .select('steam_id')
                    .eq('id', session.user.id)
                    .single()
                    .then(({ data, error }) => {
                        if (error) console.error('Profile fetch error:', error);
                        if (data?.steam_id) setSteamId(data.steam_id);
                    });
            }
        });

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_, session) => {
            setUser(session?.user ?? null);
        });

        return () => subscription.unsubscribe();
    }, []);

    useEffect(() => {
        if (!user && activeBlade !== 'auth') {
            setActiveBlade('auth');
        }
    }, [user, activeBlade]);

    useEffect(() => {
        if (!user?.id) return;

        const updateHeartbeat = async () => {
            const now = new Date().toISOString();
            await supabase
                .from('profiles')
                .update({ last_active: now })
                .eq('id', user.id);
        };

        updateHeartbeat();
        const interval = setInterval(updateHeartbeat, 15000);

        return () => clearInterval(interval);
    }, [user?.id]);

    useEffect(() => {
        const saved = localStorage.getItem('eco-gg-theme');
        if (saved) {
            const { h, s, v } = JSON.parse(saved);
            setHue(h);
            setSaturation(s);
            setValue(v);
        }
    }, []);

    useEffect(() => {
        if (hue !== 130 || saturation !== 80 || value !== 70) {
            localStorage.setItem('eco-gg-theme', JSON.stringify({ h: hue, s: saturation, v: value }));
        }
    }, [hue, saturation, value]);

    const theme = useMemo(() => {
        const rgb = hsvToRgb(hue, saturation, value);
        const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
        const text = autoTextColor(rgb.r, rgb.g, rgb.b);
        return { rgb, hex, text };
    }, [hue, saturation, value]);

    useEffect(() => {
        document.documentElement.style.setProperty('--accent-rgb', `${theme.rgb.r}, ${theme.rgb.g}, ${theme.rgb.b}`);
        document.documentElement.style.setProperty('--accent-text', theme.text);
    }, [theme]);

    useEffect(() => {
        if (!user) return;

        const fetchMembers = async () => {
            setLoadingMembers(true);
            const { data } = await supabase
                .from('profiles')
                .select('id, last_active')
                .not('last_active', 'is', null);

            setMembers(data || []);
            setLoadingMembers(false);
        };

        fetchMembers();
        const interval = setInterval(fetchMembers, 30000);
        return () => clearInterval(interval);
    }, [user]);

    useEffect(() => {
        if (!steamId) return;

        const fetchSteam = async () => {
            setLoadingSteam(true);
            setSteamError(null);

            try {
                const [profileRes, gamesRes] = await Promise.all([
                    axios.get('/api/steam/player/' + steamId),
                    axios.get('/api/steam/games/' + steamId),
                ]);

                setSteamProfile(profileRes.data.response.players[0]);
                setOwnedGames(gamesRes.data.response.games || []);
            } catch (error) {
                console.error('Steam fetch error:', error);
                setSteamError('Failed to fetch Steam data');
            } finally {
                setLoadingSteam(false);
            }
        };

        fetchSteam();
    }, [steamId]);

    useEffect(() => {
        if (activeBlade !== 'community-hub') return;

        const channel = supabase.channel(`chat:${activeChannel}`);

        channel
            .on('broadcast', { event: 'new-message' }, ({ payload }) => {
                setMessages((prev) => [...prev, payload]);
            })
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [activeChannel, activeBlade]);

    const handleSend = () => {
        if (!draft.trim() || !user) return;

        const msg = {
            id: Date.now(),
            author: user.id,
            text: draft,
            ts: new Date().toISOString(),
        };

        supabase.channel(`chat:${activeChannel}`).send({
            type: 'broadcast',
            event: 'new-message',
            payload: msg,
        });

        setDraft('');
        setIsTyping(false);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') handleSend();
    };

    useEffect(() => {
        if (activeSettingsTab !== 'moderation' || !user) return;

        const fetchMod = async () => {
            const serverId = 'placeholder-server-id'; // Replace with real server ID later

            const { data: settings } = await supabase
                .from('moderation_settings')
                .select('*')
                .eq('server_id', serverId)
                .single();

            if (settings) setModSettings(settings);

            const { data: bans } = await supabase
                .from('bans')
                .select('username')
                .eq('server_id', serverId);

            setBannedUsers(bans?.map((b) => b.username) || []);
        };

        fetchMod();
    }, [activeSettingsTab, user]);

    const handleSteamLogin = async () => {
        try {
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'steam',
                options: {
                    redirectTo: window.location.origin + '/#server-profile',
                },
            });

            if (error) throw error;
        } catch (error) {
            console.error('Steam login error:', error);
            alert('Failed to start Steam login. Please try again.');
        }
    };

    const handleCreateServer = async () => {
        if (!user) return alert('Login required');
        if (!newServerName.trim()) return alert('Enter server name');

        const { data, error } = await supabase
            .from('servers')
            .insert({
                name: newServerName.trim(),
                description: newServerDesc.trim(),
                owner_id: user.id,
                created_at: new Date().toISOString(),
            })
            .select()
            .single();

        if (error) alert('Error creating server: ' + error.message);
        else {
            alert(`Server "${data.name}" created!`);
            setNewServerName('');
            setNewServerDesc('');
        }
    };

    const getTransitionClasses = (blade: Blade, isEntering: boolean) => {
        const currentIndex = bladeOrder.indexOf(activeBlade);
        const bladeIndex = bladeOrder.indexOf(blade);
        if (isEntering) {
            return currentIndex > bladeIndex ? 'entering-right' : 'entering-left';
        } else {
            return currentIndex > bladeIndex ? 'exiting-left' : 'exiting-right';
        }
    };

    useEffect(() => {
        setPrevBlade(activeBlade);
    }, [activeBlade]);

    const renderBladeContent = (blade: Blade) => {
        switch (blade) {
            case 'auth':
                return (
                    <div className="min-h-full flex items-center justify-center p-8">
                        <div className="card p-10 max-w-md w-full text-center space-y-8">
                            <h2 className="text-3xl font-bold">Welcome to ECO.gg</h2>
                            <p className="text-[var(--text-secondary)] text-lg">
                                Sign in with Steam to get started
                            </p>

                            <button
                                className="btn btn-primary w-full py-5 text-xl font-semibold flex items-center justify-center gap-3 shadow-[var(--shadow-glow)] hover:shadow-[var(--shadow-glow)] transition"
                                onClick={() => {
                                    window.location.href = 'https://eco-gg-steam-proxy.vercel.app/api/auth/steam?mode=login';
                                }}
                            >
                                <img src="https://community.akamai.steamstatic.com/public/images/signinthroughsteam/sits_01.png" alt="Steam" className="h-8" />
                                Sign in with Steam
                            </button>

                            <p className="text-sm text-[var(--text-secondary)] pt-6">
                                We use Steam to verify your account and pull your profile/games. No passwords needed.
                            </p>
                        </div>
                    </div>
                );

            case 'server-info':
                return (
                    <div className="blade-slide p-8">
                        <h2 className="text-2xl font-bold mb-6">Server Information</h2>
                        <p className="text-[var(--text-secondary)] mb-4">Welcome to ECO.gg - Tri-Cities Raiders!</p>
                        <div className="info-grid grid grid-cols-2 gap-4">
                            <div className="card p-4">
                                <h3 className="font-semibold mb-2">Server Status</h3>
                                <p>Online • 24/7 Uptime</p>
                            </div>
                            <div className="card p-4">
                                <h3 className="font-semibold mb-2">Players</h3>
                                <p>42 / 100</p>
                            </div>
                            <div className="card p-4">
                                <h3 className="font-semibold mb-2">Version</h3>
                                <p>ECO 0.9.7</p>
                            </div>
                            <div className="card p-4">
                                <h3 className="font-semibold mb-2">Map Size</h3>
                                <p>4km²</p>
                            </div>
                        </div>
                        <div className="rules-section mt-8">
                            <h3 className="text-xl font-semibold mb-4">Server Rules</h3>
                            <ul className="list-disc pl-6 space-y-2 text-[var(--text-secondary)]">
                                <li>No griefing or raiding without consent</li>
                                <li>Respect other players' builds</li>
                                <li>Keep chat friendly and inclusive</li>
                                <li>Report bugs to admins immediately</li>
                            </ul>
                        </div>
                    </div>
                );

            case 'community-hub':
                return (
                    <div className="comm-view">
                        <div className="channels-sidebar">
                            <h3 className="text-lg font-semibold mb-4">Channels</h3>
                            <ul className="space-y-2">
                                {['general', 'raids', 'builds', 'trading', 'off-topic'].map(channel => (
                                    <li
                                        key={channel}
                                        className={`channel-item cursor-pointer ${activeChannel === channel ? 'active' : ''}`}
                                        onClick={() => setActiveChannel(channel)}
                                    >
                                        # {channel}
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div className="chat-area">
                            <div className="chat-header">
                                # {activeChannel}
                            </div>
                            <div className="chat-messages">
                                {messages.map(msg => (
                                    <div key={msg.id} className={`message message-${msg.author === user?.id ? 'self' : 'other'}`}>
                                        <div className="message-row">
                                            <div className="message-pfp" />
                                            <div className="message-content">
                                                <div className="message-header">
                                                    <span className="message-author">{msg.author}</span>
                                                    <span className="message-time">{formatDistanceToNow(new Date(msg.ts), { addSuffix: true })}</span>
                                                </div>
                                                <p>{msg.text}</p>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                                {isTyping && (
                                    <div className="typing-bubble">
                                        <div className="typing-dots">
                                            <span />
                                            <span />
                                            <span />
                                        </div>
                                        Someone is typing...
                                    </div>
                                )}
                            </div>
                            <div className="chat-input">
                                <button className="emoji-btn">😀</button>
                                <input
                                    type="text"
                                    value={draft}
                                    onChange={e => {
                                        setDraft(e.target.value);
                                        setIsTyping(!!e.target.value);
                                    }}
                                    onKeyDown={handleKeyDown}
                                    placeholder="Type a message..."
                                />
                                <button className="send-btn" onClick={handleSend}>
                                    Send
                                </button>
                            </div>
                        </div>
                        <div className="member-sidebar">
                            <h3 className="member-header">Members ({members.length})</h3>
                            <div className="member-list space-y-2">
                                {loadingMembers ? (
                                    <p className="text-center text-[var(--text-secondary)]">Loading members...</p>
                                ) : (
                                    members.map(member => (
                                        <div key={member.id} className="member-item">
                                            <div className="member-avatar" />
                                            <span className="member-name">User {member.id.slice(0, 8)}</span>
                                            <div className={`member-status ${member.last_active ? 'online' : 'offline'}`} />
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                );

            case 'server-schedule':
                return (
                    <div className="blade-slide p-6 md:p-8">
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                            <h2 className="text-2xl font-bold">Server Schedule</h2>
                            <select className="input px-4 py-2 w-40">
                                <option>February 2024</option>
                            </select>
                        </div>
                        <div className="calendar bg-[var(--glass-bg)] backdrop-blur-lg border border-[rgba(255,255,255,0.1)] rounded-2xl p-6 shadow-soft overflow-hidden">
                            <div className="weekdays grid grid-cols-7 gap-2 mb-4 text-center font-semibold text-[var(--text-secondary)]">
                                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                                    <div key={day}>{day}</div>
                                ))}
                            </div>
                            <div className="days-grid grid grid-cols-7 gap-2 auto-rows-fr text-center">
                                {Array.from({ length: 3 }).map((_, i) => (
                                    <div key={`empty-${i}`} className="p-4 rounded-xl bg-transparent"></div>
                                ))}
                                {Array.from({ length: 29 }).map((_, i) => {
                                    const day = i + 1;
                                    const isToday = day === 19;
                                    return (
                                        <div
                                            key={day}
                                            className={`day p-4 rounded-xl transition-all cursor-pointer
                        ${isToday ? 'bg-[var(--accent)]/20 border border-[var(--accent)] text-[var(--accent)] font-bold' : 'hover:bg-[rgba(255,255,255,0.05)]'}
                      `}
                                        >
                                            {day}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                        <div className="upcoming mt-10">
                            <h3 className="text-xl font-semibold mb-4">Upcoming Events</h3>
                            <div className="space-y-4">
                                <div className="card p-5">
                                    <div className="flex justify-between items-start">
                                        <div>
                                            <h4 className="font-semibold">Weekly Raid Night</h4>
                                            <p className="text-[var(--text-secondary)] text-sm">Every Friday @ 8PM PST</p>
                                        </div>
                                        <span className="text-xs bg-[var(--accent)]/20 text-[var(--accent)] px-3 py-1 rounded-full">Recurring</span>
                                    </div>
                                </div>
                                <div className="card p-5">
                                    <div className="flex justify-between items-start">
                                        <div>
                                            <h4 className="font-semibold">Server Maintenance</h4>
                                            <p className="text-[var(--text-secondary)] text-sm">Feb 15, 2AM-4AM PST</p>
                                        </div>
                                        <span className="text-xs bg-red-500/20 text-red-400 px-3 py-1 rounded-full">One-time</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                );

            case 'server-profile':
                return (
                    <div className="server-profile min-h-full px-4 py-8 md:px-8 lg:px-12 max-w-5xl mx-auto space-y-8 lg:space-y-10">
                        {/* Hero Card */}
                        <div className="card p-6 md:p-8 lg:p-10 rounded-2xl text-center">
                            <div className="avatar-ripple-container relative inline-block mb-4">
                                <img
                                    src={steamProfile?.avatarfull || ecoLogo}
                                    alt="Avatar"
                                    className="w-32 h-32 md:w-40 md:h-40 rounded-full object-cover ring-4 ring-[var(--accent)]/30 shadow-[var(--shadow-glow)] transition hover:ring-[var(--accent)]/50"
                                />
                                <div className="absolute -bottom-1 -right-1 w-8 h-8 bg-green-500 rounded-full border-4 border-[var(--bg-primary)] z-10" />
                            </div>
                            <h2 className="text-3xl md:text-4xl font-semibold mb-2">{steamProfile?.personaname || "Kaitlynn UwU"}</h2>
                            <p className="text-lg text-[var(--text-secondary)] mb-3">
                                Steam ID: <a href={`https://steamcommunity.com/profiles/${steamProfile?.steamid}`} target="_blank" rel="noopener noreferrer" className="text-[var(--accent)] hover:underline">
                                    {steamProfile?.steamid || "765611198044000688"}
                                </a>
                            </p>
                            <div className="flex flex-wrap justify-center gap-6 md:gap-8">
                                <span className="px-6 py-2 bg-[var(--bg-secondary)]/80 backdrop-blur-sm border border-[rgba(255,255,255,0.1)] rounded-full text-base font-medium text-[var(--accent)] transition hover:bg-[var(--accent)]/20 hover:shadow-[var(--shadow-glow)]/30">
                                    Gamer
                                </span>
                                <span className="px-6 py-2 bg-[var(--bg-secondary)]/80 backdrop-blur-sm border border-[rgba(255,255,255,0.1)] rounded-full text-base font-medium text-[var(--accent)] transition hover:bg-[var(--accent)]/20 hover:shadow-[var(--shadow-glow)]/30">
                                    Creator
                                </span>
                                <span className="px-6 py-2 bg-[var(--bg-secondary)]/80 backdrop-blur-sm border border-[rgba(255,255,255,0.1)] rounded-full text-base font-medium text-[var(--accent)] transition hover:bg-[var(--accent)]/20 hover:shadow-[var(--shadow-glow)]/30">
                                    Eco Warrior
                                </span>
                            </div>
                        </div>

                        {/* Stats */}
                        <div className="card p-6 md:p-8 lg:p-10 rounded-2xl overflow-hidden isolate">
                            <h3 className="text-2xl font-semibold mb-6 text-center">Stats</h3>
                            <div className="grid grid-cols-2 gap-6 md:gap-8 text-center">
                                <div className="space-y-2">
                                    <div className="text-base uppercase font-semibold text-[var(--text-secondary)]">Level</div>
                                    <div className="text-3xl font-bold">Sprout</div>
                                </div>
                                <div className="space-y-2">
                                    <div className="text-base uppercase font-semibold text-[var(--text-secondary)]">Rep</div>
                                    <div className="text-3xl font-bold text-yellow-400">420</div>
                                </div>
                                <div className="space-y-2">
                                    <div className="text-base uppercase font-semibold text-[var(--text-secondary)]">Status</div>
                                    <div className="text-2xl font-bold text-green-400">Online • Rust</div>
                                </div>
                                <div className="space-y-2">
                                    <div className="text-base uppercase font-semibold text-[var(--text-secondary)]">Playtime</div>
                                    <div className="text-3xl font-bold">
                                        {Math.round(ownedGames.reduce((sum, g) => sum + g.playtime_forever, 0) / 60)} hrs
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Top Games */}
                        {ownedGames.length > 0 && (
                            <div className="card p-6 md:p-8 lg:p-10 rounded-2xl overflow-hidden isolate">
                                <h3 className="text-2xl font-semibold mb-6 text-center">Top Games by Playtime</h3>
                                <div className="flex flex-col gap-4">
                                    {ownedGames
                                        .sort((a, b) => b.playtime_forever - a.playtime_forever)
                                        .slice(0, 8)
                                        .map((game) => {
                                            const hours = Math.round(game.playtime_forever / 60);
                                            return (
                                                <div
                                                    key={game.appid}
                                                    className="flex justify-between items-center p-4 bg-white/5 rounded-xl transition hover:bg-[var(--accent)]/10 hover:shadow-[var(--shadow-glow)]"
                                                >
                                                    <span className="font-medium text-[var(--text-primary)]">{game.name}</span>
                                                    <span className="text-[var(--text-secondary)] font-semibold tabular-nums min-w-[80px] text-right">
                                                        {hours} hrs
                                                    </span>
                                                </div>
                                            );
                                        })}
                                </div>
                            </div>
                        )}

                        {/* Theme Customizer */}
                        <div className="card p-6 md:p-8 lg:p-10 rounded-2xl mt-12">
                            <h3 className="text-2xl font-semibold mb-8 text-center">Customize Theme</h3>
                            <div className="flex flex-col gap-12 max-w-lg mx-auto">
                                {[
                                    { label: 'Hue', state: hue, set: setHue, max: 360, preview: true, labelClass: 'text-left' },
                                    { label: 'Saturation', state: saturation, set: setSaturation, max: 100, labelClass: 'text-left' },
                                    { label: 'Brightness', state: value, set: setValue, max: 100, labelClass: 'text-left' },
                                ].map(({ label, state, set, max, preview, labelClass }) => (
                                    <div key={label} className="relative">
                                        <label className={`absolute -top-5 left-0 font-medium text-[var(--text-secondary)] ${labelClass || ''}`}>
                                            {label}
                                        </label>
                                        {preview && (
                                            <div className="absolute -top-5 right-0 font-medium text-[var(--text-secondary)]">
                                                Accent Preview
                                            </div>
                                        )}
                                        <input
                                            type="range"
                                            value={state}
                                            min={0}
                                            max={max}
                                            step={1}
                                            onChange={e => set(parseInt(e.target.value))}
                                            className="ios-slider w-full h-8 bg-transparent cursor-pointer appearance-none rounded-full"
                                            style={{
                                                background: `linear-gradient(to right, var(--accent) ${(state / max) * 100}%, rgba(255,255,255,0.1) ${(state / max) * 100}%)`,
                                            }}
                                        />
                                        <div
                                            className="absolute top-1/2 -translate-y-1/2 w-16 h-16 rounded-full bg-white border-[6px] border-[var(--accent)] shadow-[0_0_24px_rgba(var(--accent-rgb),0.7)] pointer-events-none transition-all duration-200"
                                            style={{
                                                left: `calc(${(state / max) * 100}% - 32px)`,
                                                animation: 'bubble-pulse 2.8s infinite ease-in-out',
                                            }}
                                        />
                                    </div>
                                ))}
                            </div>

                            <button
                                onClick={() => { setHue(130); setSaturation(80); setValue(70); }}
                                className="btn btn-primary mt-10 w-full max-w-md mx-auto block py-5 text-lg shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-glow)] transition"
                            >
                                Reset to Default Green
                            </button>
                        </div>

                        <p className="text-center text-[var(--text-secondary)] italic pt-6 text-lg">
                            Coming soon: Steam library • Streaming status • Reputation leaderboard • More badges…
                        </p>
                    </div>
                );

            case 'server-settings':
                return (
                    <div className="settings-view">
                        <h2 className="text-2xl font-bold mb-6">Server Settings</h2>
                        <div className="settings-layout">
                            <div className="settings-sidebar">
                                {['overview', 'roles', 'channels', 'moderation', 'create-server', 'delete-server'].map(tab => (
                                    <div
                                        key={tab}
                                        className={`settings-item ${activeSettingsTab === tab ? 'active' : ''} ${tab === 'delete-server' ? 'danger' : ''}`}
                                        onClick={() => setActiveSettingsTab(tab)}
                                    >
                                        {tab.replace('-', ' ').split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')}
                                    </div>
                                ))}
                            </div>
                            <div className="settings-content">
                                {activeSettingsTab === 'overview' && (
                                    <div>
                                        <h3 className="text-xl font-semibold mb-4">Server Overview</h3>
                                        <div className="card mb-6">
                                            <label className="block mb-4">
                                                Server Name
                                                <input type="text" className="input" defaultValue="ECO.gg - Tri-Cities Raiders" />
                                            </label>
                                            <label className="block">
                                                Description
                                                <textarea className="input h-24" defaultValue="A friendly ECO server for raiders in the Tri-Cities area!"></textarea>
                                            </label>
                                        </div>
                                        <button className="btn btn-primary">Save Changes</button>
                                    </div>
                                )}

                                {activeSettingsTab === 'roles' && (
                                    <div className="space-y-8">
                                        <h3 className="text-xl font-semibold mb-4">Roles Management</h3>
                                        <div className="card p-6">
                                            <h4 className="text-lg font-semibold mb-6">Existing Roles</h4>
                                            <div className="space-y-3">
                                                {['Admin', 'Moderator', 'VIP', 'Member', 'Guest'].map((role) => (
                                                    <div
                                                        key={role}
                                                        className="flex items-center justify-between px-6 py-4 bg-white/5 rounded-xl transition-all hover:bg-[var(--accent)]/10 hover:shadow-[var(--shadow-glow)] group"
                                                    >
                                                        <div className="flex items-center gap-5">
                                                            <div
                                                                className="w-3.5 h-3.5 rounded-full"
                                                                style={{
                                                                    backgroundColor:
                                                                        role === 'Admin' ? '#ef4444' :
                                                                            role === 'Moderator' ? '#3b82f6' :
                                                                                role === 'VIP' ? '#eab308' :
                                                                                    role === 'Member' ? '#22c55e' :
                                                                                        '#6b7280',
                                                                }}
                                                            />
                                                            <span className="font-medium text-lg text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                                                                {role}
                                                            </span>
                                                        </div>

                                                        <div className="flex items-center gap-x-10 opacity-70 group-hover:opacity-100 transition-opacity">
                                                            <button className="px-5 py-2.5 text-sm font-medium rounded-lg bg-white/10 backdrop-blur-sm border border-white/10 hover:bg-[var(--accent)]/30 hover:border-[var(--accent)]/50 hover:text-[var(--accent)] hover:shadow-[var(--shadow-glow)] hover:brightness-110 hover:scale-105 transition-all duration-300 min-w-[70px] text-center">
                                                                Edit
                                                            </button>
                                                            <button className="px-5 py-2.5 text-sm font-medium rounded-lg bg-white/10 backdrop-blur-sm border border-white/10 hover:bg-red-600/30 hover:border-red-400/50 hover:text-red-300 hover:shadow-[var(--danger-glow)] hover:brightness-110 hover:scale-105 transition-all duration-300 min-w-[70px] text-center">
                                                                Delete
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="card p-6">
                                            <h4 className="text-lg font-semibold mb-8">Create New Role</h4>

                                            <div className="space-y-8">
                                                <label className="block">
                                                    <span className="block mb-3 text-base font-medium text-[var(--text-secondary)]">
                                                        Role Name
                                                    </span>
                                                    <input type="text" className="input w-full py-3.5 text-base" placeholder="e.g. Elite Raider" />
                                                </label>

                                                <label className="block">
                                                    <span className="block mb-3 text-base font-medium text-[var(--text-secondary)]">
                                                        Role Color
                                                    </span>
                                                    <div className="relative">
                                                        <input
                                                            type="color"
                                                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-14 rounded-xl"
                                                            defaultValue="#4ade80"
                                                        />
                                                        <div
                                                            className="h-14 rounded-xl border border-white/10 overflow-hidden shadow-inner flex items-center justify-center text-sm font-medium text-black/70"
                                                            style={{ backgroundColor: '#4ade80' }}
                                                        >
                                                            #4ade80
                                                        </div>
                                                    </div>
                                                </label>

                                                <div>
                                                    <p className="text-base font-medium text-[var(--text-secondary)] mb-4">
                                                        Quick Permissions
                                                    </p>
                                                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                                        {['Manage Channels', 'Kick Members', 'Ban Members', 'Manage Roles', 'View Audit Log'].map(perm => (
                                                            <label key={perm} className="flex items-center gap-3 cursor-pointer group">
                                                                <input
                                                                    type="checkbox"
                                                                    className="form-checkbox h-5 w-5 rounded border-white/30 text-[var(--accent)] focus:ring-[var(--accent)]/30 bg-white/5 group-hover:bg-white/10 transition"
                                                                />
                                                                <span className="text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                                                                    {perm}
                                                                </span>
                                                            </label>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex justify-end mt-10">
                                                <button className="btn btn-primary px-10 py-4 text-base shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-glow)] transition">
                                                    Create Role
                                                </button>
                                            </div>
                                        </div>

                                        <p className="text-center text-sm text-[var(--text-secondary)] italic">
                                            Roles control what members can see and do. Higher roles override lower ones.
                                        </p>
                                    </div>
                                )}

                                {activeSettingsTab === 'channels' && (
                                    <div className="space-y-10">
                                        <h3 className="text-xl font-semibold mb-6">Channels Management</h3>

                                        <div className="card p-8">
                                            <h4 className="text-lg font-semibold mb-6">Existing Channels</h4>
                                            <div className="space-y-3">
                                                {['general', 'raids', 'builds', 'trading', 'off-topic', 'announcements'].map((channel) => (
                                                    <div
                                                        key={channel}
                                                        className="flex items-center justify-between px-6 py-4 bg-white/5 rounded-xl transition-all hover:bg-[var(--accent)]/10 hover:shadow-[var(--shadow-glow)] group"
                                                    >
                                                        <span className="font-medium text-lg text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                                                            #{channel}
                                                        </span>

                                                        <div className="flex items-center gap-x-10 opacity-70 group-hover:opacity-100 transition-opacity">
                                                            <button className="
                                px-5 py-2.5 text-sm font-medium rounded-lg 
                                bg-white/10 backdrop-blur-sm border border-white/10 
                                hover:bg-[var(--accent)]/30 hover:border-[var(--accent)]/50 
                                hover:text-[var(--accent)] hover:shadow-[var(--shadow-glow)] 
                                hover:brightness-110 hover:scale-105
                                transition-all duration-300 min-w-[70px] text-center
                              ">
                                                                Edit
                                                            </button>
                                                            <button className="
                                px-5 py-2.5 text-sm font-medium rounded-lg 
                                bg-white/10 backdrop-blur-sm border border-white/10 
                                hover:bg-red-600/30 hover:border-red-400/50 
                                hover:text-red-300 hover:shadow-[var(--danger-glow)] 
                                hover:brightness-110 hover:scale-105
                                transition-all duration-300 min-w-[70px] text-center
                              ">
                                                                Delete
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="card p-8">
                                            <h4 className="text-lg font-semibold mb-8">Create New Channel</h4>

                                            <div className="space-y-8">
                                                <label className="block">
                                                    <span className="block mb-3 text-base font-medium text-[var(--text-secondary)]">
                                                        Channel Name
                                                    </span>
                                                    <input
                                                        type="text"
                                                        className="input w-full py-3.5 text-base"
                                                        placeholder="e.g. secret-plans"
                                                    />
                                                </label>

                                                <label className="flex items-center gap-4 cursor-pointer group">
                                                    <input
                                                        type="checkbox"
                                                        className="form-checkbox h-5 w-5 rounded border-white/30 text-[var(--accent)] focus:ring-[var(--accent)]/30 bg-white/5 group-hover:bg-white/10 transition"
                                                    />
                                                    <span className="text-base text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                                                        Private Channel (members only)
                                                    </span>
                                                </label>
                                            </div>

                                            <div className="flex justify-end mt-10">
                                                <button className="btn btn-primary px-10 py-4 text-base shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-glow)] transition">
                                                    Create Channel
                                                </button>
                                            </div>
                                        </div>

                                        <p className="text-center text-sm text-[var(--text-secondary)] italic pt-4">
                                            Channels organize conversations. Private channels are visible only to invited members or roles.
                                        </p>
                                    </div>
                                )}

                                {activeSettingsTab === 'moderation' && (
                                    <div className="space-y-8">
                                        <h3 className="text-xl font-semibold mb-4">Moderation Settings</h3>
                                        <div className="card p-6">
                                            <div className="space-y-4 mb-8">
                                                <label className="flex items-center gap-3">
                                                    <input
                                                        type="checkbox"
                                                        checked={modSettings.autoMod}
                                                        onChange={(e) => setModSettings({ ...modSettings, autoMod: e.target.checked })}
                                                        className="form-checkbox text-[var(--accent)]"
                                                    />
                                                    Enable Auto-Moderation
                                                </label>
                                                <label className="flex items-center gap-3">
                                                    <input
                                                        type="checkbox"
                                                        checked={modSettings.profanityFilter}
                                                        onChange={(e) => setModSettings({ ...modSettings, profanityFilter: e.target.checked })}
                                                        className="form-checkbox text-[var(--accent)]"
                                                    />
                                                    Filter Profanity
                                                </label>
                                                <label className="flex items-center gap-3">
                                                    <input
                                                        type="checkbox"
                                                        checked={modSettings.blockLinks}
                                                        onChange={(e) => setModSettings({ ...modSettings, blockLinks: e.target.checked })}
                                                        className="form-checkbox text-[var(--accent)]"
                                                    />
                                                    Block Spam Links
                                                </label>
                                            </div>

                                            <button className="btn btn-primary mb-8" onClick={async () => {
                                                const serverId = 'placeholder-server-id';
                                                await supabase.from('moderation_settings').upsert({
                                                    ...modSettings,
                                                    server_id: serverId,
                                                });
                                                alert('Moderation settings saved!');
                                            }}>
                                                Save Moderation Settings
                                            </button>

                                            <h4 className="text-lg font-semibold mb-4">Banned Users</h4>
                                            <div className="space-y-3">
                                                {bannedUsers.map((user) => (
                                                    <div
                                                        key={user}
                                                        className="flex justify-between items-center p-4 bg-white/5 rounded-xl"
                                                    >
                                                        <span>{user}</span>
                                                        <button
                                                            className="text-sm text-red-400 hover:text-red-300"
                                                            onClick={async () => {
                                                                alert(`Unbanned ${user}`);
                                                            }}
                                                        >
                                                            Unban
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {activeSettingsTab === 'delete-server' && (
                                    <div className="space-y-6">
                                        <h3 className="text-xl font-semibold mb-4 text-red-500">Danger Zone</h3>
                                        <div className="card p-6 border border-red-500/30 bg-red-950/20">
                                            <p className="mb-6 text-[var(--text-secondary)]">
                                                Deleting this server is <strong>permanent</strong> and cannot be undone. All channels, roles, messages, and settings will be lost forever.
                                            </p>
                                            <div className="flex items-center gap-4 mb-6">
                                                <input
                                                    type="text"
                                                    className="input flex-1"
                                                    placeholder="Type server name to confirm"
                                                />
                                                <button className="btn btn-danger whitespace-nowrap">Delete Server</button>
                                            </div>
                                            <p className="text-sm text-red-400 italic">
                                                This action cannot be reversed. Proceed with caution.
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                );

            case 'store-page':
                return (
                    <div className="store-view">
                        <h2 className="text-2xl font-bold mb-6">ECO.gg Store</h2>
                        <p className="text-[var(--text-secondary)] mb-8">Purchase boosts, cosmetics, and eco-themed items to enhance your server experience! 🌿</p>
                        <div className="store-grid">
                            {[
                                { name: 'Eco Boost', desc: 'Double your resource gathering for 24 hours', price: '$4.99', img: 'https://via.placeholder.com/280x160?text=Eco+Boost' },
                                { name: 'Custom Avatar Frame', desc: 'Unique green leaf frame for your profile', price: '$2.99', img: 'https://via.placeholder.com/280x160?text=Avatar+Frame' },
                                { name: 'Server VIP Pass', desc: 'Priority access and exclusive channels for 1 month', price: '$9.99', img: 'https://via.placeholder.com/280x160?text=VIP+Pass' },
                                { name: 'Eco Emote Pack', desc: '20 nature-themed emotes for chat', price: '$1.99', img: 'https://via.placeholder.com/280x160?text=Emote+Pack' },
                                { name: 'Build Kit', desc: 'Starter pack with rare building materials', price: '$3.99', img: 'https://via.placeholder.com/280x160?text=Build+Kit' },
                                { name: 'Raid Shield', desc: 'Protect your base from raids for 48 hours', price: '$5.99', img: 'https://via.placeholder.com/280x160?text=Raid+Shield' },
                            ].map(item => (
                                <div key={item.name} className="store-item">
                                    <img src={item.img} alt={item.name} />
                                    <h4>{item.name}</h4>
                                    <p>{item.desc}</p>
                                    <div className="price">{item.price}</div>
                                    <button className="btn btn-primary">Buy Now</button>
                                </div>
                            ))}
                        </div>
                    </div>
                );

            default:
                return null;
        }
    };

    return (
        <div className="app">
            <div className="app-header">
                {server ? server.name : 'ECO.gg'}
                {user && (
                    <button onClick={handleLogout} className="btn btn-danger ml-auto">
                        Logout
                    </button>
                )}
            </div>

            <div className="app-body">
                <div className="blade-rail">
                    <img src={ecoLogo} alt="Eco.gg Logo" className="logo-icon" />
                    <div className="server active">E</div>
                    <div className="server">R</div>
                    <div className="server">+</div>
                </div>

                <div className="main">
                    <div className="blade-tabs">
                        <button
                            className={`blade-tab ${activeBlade === 'server-info' ? 'active' : ''}`}
                            onClick={() => setActiveBlade('server-info')}
                        >
                            Server Info
                        </button>
                        <button
                            className={`blade-tab ${activeBlade === 'community-hub' ? 'active' : ''}`}
                            onClick={() => setActiveBlade('community-hub')}
                        >
                            Community Hub
                        </button>
                        <button
                            className={`blade-tab ${activeBlade === 'server-schedule' ? 'active' : ''}`}
                            onClick={() => setActiveBlade('server-schedule')}
                        >
                            Server Schedule
                        </button>
                        <button
                            className={`blade-tab ${activeBlade === 'server-profile' ? 'active' : ''}`}
                            onClick={() => setActiveBlade('server-profile')}
                        >
                            Server Profile
                        </button>
                        <button
                            className={`blade-tab ${activeBlade === 'server-settings' ? 'active' : ''}`}
                            onClick={() => setActiveBlade('server-settings')}
                        >
                            Server Settings
                        </button>
                        <button
                            className={`blade-tab ${activeBlade === 'store-page' ? 'active' : ''}`}
                            onClick={() => setActiveBlade('store-page')}
                        >
                            Store Page
                        </button>
                    </div>

                    <div className="blade-content-wrapper">
                        {prevBlade && prevBlade !== activeBlade && (
                            <div className={`blade-content ${getTransitionClasses(prevBlade, false)}`} key={`prev-${prevBlade}`}>
                                {renderBladeContent(prevBlade)}
                            </div>
                        )}

                        <div className={`blade-content ${getTransitionClasses(activeBlade, true)}`} key={activeBlade}>
                            {renderBladeContent(activeBlade)}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default App;