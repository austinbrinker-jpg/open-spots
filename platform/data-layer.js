/**
 * OSF data layer: swaps the demo's embedded JSON for the live Supabase database.
 * (c) 2026 Austin Brinker. Built for Academic Athletes under exclusive license.
 *
 * Design goal: the existing UI code in app.js expects a global `DATA` array of
 * school objects. This module produces exactly that shape from Postgres, so the
 * interface stays intact and only its source changes. Nothing else in app.js
 * has to know a database exists.
 *
 * Load order in the page:
 *   <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
 *   <script src="data-layer.js"></script>
 *   <script>OSF.boot().then(() => initApp(OSF.DATA))</script>
 */

(function (global) {
  'use strict';

  // The anon key is PUBLIC by design. It is safe in the browser because row
  // level security in schema.sql decides what each signed-in user may read.
  // The service key never appears here.
  const CONFIG = {
    url: global.OSF_SUPABASE_URL || '',
    anonKey: global.OSF_SUPABASE_ANON_KEY || '',
  };

  const OSF = {
    DATA: [],
    session: null,
    role: null,          // 'member' | 'client' | 'admin' | null
    hasAccess: false,
    db: null,
  };

  OSF.init = function () {
    if (!global.supabase) throw new Error('supabase-js failed to load');
    OSF.db = global.supabase.createClient(CONFIG.url, CONFIG.anonKey);
    return OSF.db;
  };

  // ---------- auth ----------

  OSF.signIn = async function (email, password) {
    const { data, error } = await OSF.db.auth.signInWithPassword({ email, password });
    if (error) throw error;
    OSF.session = data.session;
    await OSF.loadRole();
    return OSF.role;
  };

  // Magic-link sign-in: no password for the family to forget or reuse.
  OSF.sendLoginLink = async function (email) {
    const { error } = await OSF.db.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: global.location.origin },
    });
    if (error) throw error;
    return true;
  };

  OSF.signUp = async function (email, password) {
    const { data, error } = await OSF.db.auth.signUp({
      email, password,
      options: { emailRedirectTo: window.location.origin + '/auth.html' },
    });
    if (error) throw error;
    return data; // data.session is null when email confirmation is required
  };

  OSF.signInGoogle = async function () {
    const { error } = await OSF.db.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + '/auth.html' },
    });
    if (error) throw error;
  };

  OSF.signOut = async function () {
    await OSF.db.auth.signOut();
    OSF.session = null; OSF.role = null; OSF.hasAccess = false; OSF.DATA = [];
  };

  OSF.loadRole = async function () {
    const { data: { session } } = await OSF.db.auth.getSession();
    OSF.session = session;
    if (!session) { OSF.role = null; OSF.hasAccess = false; return null; }

    const { data: profile } = await OSF.db
      .from('profiles').select('role').eq('id', session.user.id).single();
    OSF.role = profile ? profile.role : 'member';

    if (OSF.role === 'admin' || OSF.role === 'client') { OSF.hasAccess = true; return OSF.role; }

    const { data: sub } = await OSF.db
      .from('subscriptions').select('status,current_period_end')
      .eq('user_id', session.user.id).maybeSingle();
    OSF.hasAccess = !!(sub && sub.status === 'active');
    return OSF.role;
  };

  // ---------- reference data ----------

  // Postgres caps rows per request; page through so all 1,071 arrive.
  async function pageAll(table, select, pageSize = 1000) {
    const out = [];
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await OSF.db.from(table).select(select).range(from, from + pageSize - 1);
      if (error) throw new Error(table + ': ' + error.message);
      out.push(...data);
      if (data.length < pageSize) break;
    }
    return out;
  }

  const emptyOpen = () => ({ g: 0, f: 0, c: 0, total: 0, floor: 0, ceiling: null });

  /**
   * Assemble the DATA array the UI expects. Openings arrive as floor/ceiling
   * ranges; `total` is kept as the floor so existing sort and filter code keeps
   * working, while `ceiling` carries the attrition-adjusted upper bound.
   */
  OSF.loadSchools = async function () {
    const [schools, rosters, openings, attrition, overrides] = await Promise.all([
      pageAll('schools', 'id,name,division,conference,location,state,admit_rate,admit_pct,test_policy,sat_low,act_low,aid,aid_tier,academic_tier,mbb_note,program_score'),
      pageAll('rosters', 'school_id,season,total,counts,source_url,confidence,note'),
      pageAll('openings', 'school_id,class_year,position,floor_count,ceiling_count,basis_season,confidence,caveat'),
      pageAll('attrition', 'school_id,avg_annual_loss,avg_graduating,seasons_compared,method_note'),
      pageAll('overrides', 'school_id,field,value,said_by,said_on,created_at'),
    ]);

    const rosterBy = {}, attrBy = {}, overBy = {};
    for (const r of rosters) {
      const prev = rosterBy[r.school_id];
      // prefer the most recent season on file
      if (!prev || String(r.season) > String(prev.season)) rosterBy[r.school_id] = r;
    }
    for (const a of attrition) attrBy[a.school_id] = a;
    for (const o of overrides) (overBy[o.school_id] = overBy[o.school_id] || []).push(o);

    const openBy = {};
    for (const o of openings) {
      const y = openBy[o.school_id] = openBy[o.school_id] || {};
      const yr = y[o.class_year] = y[o.class_year] || emptyOpen();
      if (o.position === 'total') {
        yr.total = o.floor_count; yr.floor = o.floor_count; yr.ceiling = o.ceiling_count;
        yr.caveat = o.caveat; yr.basisSeason = o.basis_season; yr.confidence = o.confidence;
      } else {
        yr[o.position] = o.floor_count;
      }
    }

    OSF.DATA = schools.map((s) => {
      const r = rosterBy[s.id] || {};
      const a = attrBy[s.id];
      const o = openBy[s.id] || {};
      const ov = overBy[s.id] || [];
      return {
        id: s.id,
        name: s.name,
        division: s.division,
        conference: s.conference,
        location: s.location,
        region: s.state,
        admitRate: s.admit_rate,
        admitPct: s.admit_pct != null ? s.admit_pct : (typeof s.admit_rate === 'string' && /^~?\d+(\.\d+)?%$/.test(s.admit_rate.trim()) ? parseFloat(s.admit_rate.replace(/[^0-9.]/g, '')) : null),
        testRange: s.test_policy,
        satLow: s.sat_low,
        actLow: s.act_low,
        aid: s.aid,
        aidTier: s.aid_tier,
        academicTier: s.academic_tier,
        program: s.mbb_note,
        programScore: s.program_score,
        rosterYear: r.season || null,
        rosterSize: r.total ?? null,
        rosterUrl: r.source_url || null,
        rosterConfidence: r.confidence || null,
        rosterNote: r.note || null,
        dataStatus: r.total == null ? 'unavailable' : 'ok',
        attrition: a ? a.avg_annual_loss : null,
        attritionBasis: a ? a.method_note : null,
        openings: { 2027: o[2027] || null, 2028: o[2028] || null },
        // Scott's intel outranks scraped data; the UI shows these with attribution.
        overrides: ov.sort((x, y) => String(y.said_on || y.created_at).localeCompare(String(x.said_on || x.created_at))),
      };
    });
    return OSF.DATA;
  };

  /** Human-readable openings string with the honesty rules baked in. */
  OSF.openingsLabel = function (school, year) {
    if (school.dataStatus === 'unavailable') return 'Roster not verified';
    const o = school.openings[year];
    if (!o) return 'No projection';
    const base = o.ceiling && o.ceiling > o.floor
      ? o.floor + ' to ' + o.ceiling + ' projected'
      : o.floor + ' projected';
    return base;
  };

  // ---------- boot ----------

  OSF.boot = async function () {
    OSF.init();
    await OSF.loadRole();
    // NOTE: boot no longer blocks on loadSchools. Pages decide when to load the
    // database so they can show progress instead of a frozen screen.
    OSF.db.auth.onAuthStateChange(async () => {
      await OSF.loadRole();
      global.dispatchEvent(new CustomEvent('osf:auth', { detail: { role: OSF.role, hasAccess: OSF.hasAccess } }));
    });
    return OSF;
  };

  global.OSF = OSF;
})(window);
