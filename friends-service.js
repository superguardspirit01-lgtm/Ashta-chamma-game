// FriendsService: Public Friend ID generation, read-only public profiles, and friend requests.
// Uses real Supabase REST API when window.ASHTA_SUPABASE_CONFIG = { url, anonKey } is configured.
// Otherwise runs in clearly labeled Local Preview Mode using localStorage (no fake networking).
const FriendsService = (() => {
  const DIR_KEY = 'ashta_chamma_friends_store_v1';
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function generateFriendId(existingSet = null) {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        const bytes = new Uint8Array(6);
        crypto.getRandomValues(bytes);
        for (let i = 0; i < 6; i++) code += ALPHABET[bytes[i] % ALPHABET.length];
      } else {
        for (let i = 0; i < 6; i++) code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
      }
      const id = `AC-${code}`;
      if (!existingSet || !existingSet.has(id)) return id;
    }
    return `AC-${Date.now().toString(36).slice(-6).toUpperCase()}`;
  }

  function normalizeFriendId(raw) {
    return String(raw || '').trim().toUpperCase();
  }

  function isConfigured() {
    const cfg = window.ASHTA_SUPABASE_CONFIG;
    return Boolean(cfg && cfg.url && cfg.anonKey);
  }

  function getMode() {
    return isConfigured() ? 'remote' : 'local';
  }

  function getDefaultDirectory() {
    return {
      profiles: {
        'AC-7K9M2P': {
          friendId: 'AC-7K9M2P',
          name: 'Arjun',
          avatar: '🦁',
          level: 4,
          title: 'Spiral Master',
          xp: 120,
          matches: 22,
          wins: 12,
          achievements: ['first_match', 'first_win', 'wins_5']
        },
        'AC-4P8R3T': {
          friendId: 'AC-4P8R3T',
          name: 'Priya',
          avatar: '🌟',
          level: 3,
          title: 'Rising Player',
          xp: 75,
          matches: 15,
          wins: 9,
          achievements: ['first_match', 'first_win', 'wins_5']
        },
        'AC-9N2W6X': {
          friendId: 'AC-9N2W6X',
          name: 'Karthik',
          avatar: '🐯',
          level: 2,
          title: 'Rising Player',
          xp: 40,
          matches: 11,
          wins: 5,
          achievements: ['first_match', 'first_win']
        }
      },
      // Array of { id, fromId, toId, status: 'pending'|'accepted'|'declined', createdAt }
      requests: [
        { id: 'seed-req-1', fromId: 'AC-4P8R3T', toId: '', status: 'pending', createdAt: Date.now() - 3600000 }
      ],
      // Array of [friendIdA, friendIdB]
      friendships: []
    };
  }

  function loadLocalDir() {
    try {
      const raw = localStorage.getItem(DIR_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.profiles) return parsed;
      }
    } catch (_) {}
    const fresh = getDefaultDirectory();
    saveLocalDir(fresh);
    return fresh;
  }

  function saveLocalDir(dir) {
    try {
      localStorage.setItem(DIR_KEY, JSON.stringify(dir));
    } catch (_) {}
  }

  function toPublicProfile(user) {
    if (!user) return null;
    const level = Number(user.level) || 1;
    const title = level >= 10 ? 'Chamma Legend'
      : level >= 6 ? 'Royal Strategist'
      : level >= 4 ? 'Spiral Master'
      : level >= 2 ? 'Rising Player'
      : 'Novice';
    const unlockedAch = [];
    if ((user.matches || 0) >= 1) unlockedAch.push('first_match');
    if ((user.wins || 0) >= 1) unlockedAch.push('first_win');
    if ((user.wins || 0) >= 5) unlockedAch.push('wins_5');
    if ((user.ownedSkins || []).length >= 6) unlockedAch.push('collector');
    if (level >= 3) unlockedAch.push('level_3');

    return {
      friendId: normalizeFriendId(user.friendId),
      name: String(user.name || 'Player').slice(0, 18),
      avatar: user.avatar || '👑',
      level,
      title,
      xp: Number(user.xp) || 0,
      matches: Number(user.matches) || 0,
      wins: Number(user.wins) || 0,
      achievements: unlockedAch
    };
  }

  async function remoteFetch(path, options = {}) {
    const cfg = window.ASHTA_SUPABASE_CONFIG;
    const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cfg.anonKey}`,
        ...(options.headers || {})
      }
    });
    if (!res.ok) throw new Error(`Request failed (${res.status})`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  return {
    getMode,
    normalizeFriendId,
    generateFriendId,
    toPublicProfile,

    ensureUserFriendId(user) {
      if (!user) return null;
      if (!user.friendId || !/^AC-[A-Z0-9]{6}$/.test(user.friendId)) {
        const dir = loadLocalDir();
        const used = new Set(Object.keys(dir.profiles));
        user.friendId = generateFriendId(used);
      }
      return user.friendId;
    },

    async syncMyPublicProfile(user) {
      if (!user) return;
      this.ensureUserFriendId(user);
      const pub = toPublicProfile(user);

      // Always keep local directory in sync for instant fallback
      const dir = loadLocalDir();
      dir.profiles[pub.friendId] = pub;
      // Seed one sample incoming request to the new player so Received Requests is demonstrable
      if (dir.requests.some(r => r.id === 'seed-req-1' && !r.toId)) {
        dir.requests = dir.requests.map(r => (r.id === 'seed-req-1' && !r.toId) ? { ...r, toId: pub.friendId } : r);
      }
      saveLocalDir(dir);

      if (isConfigured() && navigator.onLine) {
        try {
          await remoteFetch('public_profiles?on_conflict=friend_id', {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates' },
            body: JSON.stringify({
              friend_id: pub.friendId,
              display_name: pub.name,
              avatar: pub.avatar,
              level: pub.level,
              title: pub.title,
              xp: pub.xp,
              matches: pub.matches,
              wins: pub.wins,
              achievements: pub.achievements
            })
          });
        } catch (_) {}
      }
    },

    async searchByFriendId(rawId, myId) {
      if (!navigator.onLine) {
        throw new Error('OFFLINE');
      }
      const id = normalizeFriendId(rawId);
      if (!/^AC-[A-Z0-9]{6}$/.test(id)) {
        return { error: 'Enter a valid Friend ID (e.g. AC-7K9M2P).' };
      }
      if (id === normalizeFriendId(myId)) {
        return { error: 'That is your own Friend ID.' };
      }

      if (isConfigured()) {
        const rows = await remoteFetch(`public_profiles?friend_id=eq.${encodeURIComponent(id)}&select=*`);
        if (!rows || rows.length === 0) return { error: 'No player found with that Friend ID.' };
        const r = rows[0];
        return {
          profile: {
            friendId: r.friend_id,
            name: r.display_name,
            avatar: r.avatar,
            level: r.level,
            title: r.title,
            xp: r.xp,
            matches: r.matches,
            wins: r.wins,
            achievements: r.achievements || []
          }
        };
      }

      const dir = loadLocalDir();
      const profile = dir.profiles[id];
      if (!profile) return { error: 'No player found with that Friend ID in local directory.' };
      return { profile };
    },

    async getRelationships(myId) {
      if (!navigator.onLine) {
        throw new Error('OFFLINE');
      }
      const me = normalizeFriendId(myId);

      if (isConfigured()) {
        const [reqRows, friendRows] = await Promise.all([
          remoteFetch(`friend_requests?or=(from_id.eq.${me},to_id.eq.${me})&status=eq.pending&select=*`),
          remoteFetch(`friendships?or=(user_a.eq.${me},user_b.eq.${me})&select=*`)
        ]);
        const ids = new Set();
        (reqRows || []).forEach(r => { ids.add(r.from_id); ids.add(r.to_id); });
        (friendRows || []).forEach(f => { ids.add(f.user_a); ids.add(f.user_b); });
        ids.delete(me);
        const profileMap = {};
        if (ids.size > 0) {
          const idList = Array.from(ids).map(x => `"${x}"`).join(',');
          const profs = await remoteFetch(`public_profiles?friend_id=in.(${idList})&select=*`);
          (profs || []).forEach(r => {
            profileMap[r.friend_id] = {
              friendId: r.friend_id,
              name: r.display_name,
              avatar: r.avatar,
              level: r.level,
              title: r.title,
              xp: r.xp,
              matches: r.matches,
              wins: r.wins,
              achievements: r.achievements || []
            };
          });
        }
        return {
          friends: (friendRows || []).map(f => {
            const fid = f.user_a === me ? f.user_b : f.user_a;
            return profileMap[fid] || { friendId: fid, name: fid, avatar: '👤', level: 1, title: 'Novice', xp: 0, matches: 0, wins: 0, achievements: [] };
          }),
          received: (reqRows || []).filter(r => r.to_id === me).map(r => ({ id: r.id, profile: profileMap[r.from_id] || { friendId: r.from_id, name: r.from_id, avatar: '👤', level: 1, title: 'Novice', xp: 0, matches: 0, wins: 0, achievements: [] } })),
          sent: (reqRows || []).filter(r => r.from_id === me).map(r => ({ id: r.id, profile: profileMap[r.to_id] || { friendId: r.to_id, name: r.to_id, avatar: '👤', level: 1, title: 'Novice', xp: 0, matches: 0, wins: 0, achievements: [] } }))
        };
      }

      const dir = loadLocalDir();
      const friends = [];
      const seen = new Set();
      (dir.friendships || []).forEach(([a, b]) => {
        if (a === me && !seen.has(b)) { seen.add(b); if (dir.profiles[b]) friends.push(dir.profiles[b]); }
        if (b === me && !seen.has(a)) { seen.add(a); if (dir.profiles[a]) friends.push(dir.profiles[a]); }
      });
      const received = (dir.requests || [])
        .filter(r => r.status === 'pending' && r.toId === me && dir.profiles[r.fromId])
        .map(r => ({ id: r.id, profile: dir.profiles[r.fromId] }));
      const sent = (dir.requests || [])
        .filter(r => r.status === 'pending' && r.fromId === me && dir.profiles[r.toId])
        .map(r => ({ id: r.id, profile: dir.profiles[r.toId] }));

      return { friends, received, sent };
    },

    async sendRequest(myId, targetId) {
      if (!navigator.onLine) throw new Error('OFFLINE');
      const me = normalizeFriendId(myId);
      const target = normalizeFriendId(targetId);
      if (me === target) return { error: 'Cannot add yourself.' };

      const dir = loadLocalDir();
      if (!isConfigured()) {
        const alreadyFriends = (dir.friendships || []).some(([a, b]) => (a === me && b === target) || (a === target && b === me));
        if (alreadyFriends) return { error: 'Already in your Friends list.' };
        const dupReq = (dir.requests || []).some(r => r.status === 'pending' && ((r.fromId === me && r.toId === target) || (r.fromId === target && r.toId === me)));
        if (dupReq) return { error: 'A friend request already exists.' };
        dir.requests.push({ id: `req-${Date.now()}`, fromId: me, toId: target, status: 'pending', createdAt: Date.now() });
        saveLocalDir(dir);
        return { ok: true };
      }

      await remoteFetch('friend_requests', {
        method: 'POST',
        body: JSON.stringify({ from_id: me, to_id: target, status: 'pending' })
      });
      return { ok: true };
    },

    async acceptRequest(reqId, myId, fromId) {
      if (!navigator.onLine) throw new Error('OFFLINE');
      const me = normalizeFriendId(myId);
      const from = normalizeFriendId(fromId);
      if (!isConfigured()) {
        const dir = loadLocalDir();
        dir.requests = (dir.requests || []).map(r => r.id === reqId ? { ...r, status: 'accepted' } : r);
        const [a, b] = [me, from].sort();
        const exists = (dir.friendships || []).some(([x, y]) => x === a && y === b);
        if (!exists) dir.friendships.push([a, b]);
        saveLocalDir(dir);
        return { ok: true };
      }
      const [a, b] = [me, from].sort();
      await remoteFetch(`friend_requests?id=eq.${encodeURIComponent(reqId)}`, { method: 'PATCH', body: JSON.stringify({ status: 'accepted' }) });
      await remoteFetch('friendships', { method: 'POST', body: JSON.stringify({ user_a: a, user_b: b }) });
      return { ok: true };
    },

    async declineOrCancelRequest(reqId) {
      if (!navigator.onLine) throw new Error('OFFLINE');
      if (!isConfigured()) {
        const dir = loadLocalDir();
        dir.requests = (dir.requests || []).filter(r => r.id !== reqId);
        saveLocalDir(dir);
        return { ok: true };
      }
      await remoteFetch(`friend_requests?id=eq.${encodeURIComponent(reqId)}`, { method: 'DELETE' });
      return { ok: true };
    },

    async removeFriend(myId, friendId) {
      if (!navigator.onLine) throw new Error('OFFLINE');
      const me = normalizeFriendId(myId);
      const other = normalizeFriendId(friendId);
      const [a, b] = [me, other].sort();
      if (!isConfigured()) {
        const dir = loadLocalDir();
        dir.friendships = (dir.friendships || []).filter(([x, y]) => !(x === a && y === b));
        saveLocalDir(dir);
        return { ok: true };
      }
      await remoteFetch(`friendships?user_a=eq.${encodeURIComponent(a)}&user_b=eq.${encodeURIComponent(b)}`, { method: 'DELETE' });
      return { ok: true };
    }
  };
})();
