// ── GM Secrets Tab ──────────────────────────────────────────────────────────

const SECRET_CATEGORIES = ['Faction Movements', 'NPC True Motives', 'Rift & Lore', 'Long Threads', 'Ripple Events'];

const SECRET_STATUSES = [
  { value: 'hidden',   label: 'Hidden',   color: '#ef4444' },
  { value: 'hinted',   label: 'Hinted',   color: '#f59e0b' },
  { value: 'revealed', label: 'Revealed', color: '#10b981' },
];

const RIPPLE_SYSTEM_PROMPT = `You are a creative GM assistant for a Dungeon World 2 campaign called "The Great Undoing". Given one or more GM secrets and the current campaign context, generate 2-3 concrete in-world ripple effects — things that could happen in upcoming sessions as consequences of those hidden forces.

Rules:
- Each ripple must be scene-able and specific, not abstract
- Connect each ripple to at least one PC Conflict or known Threat
- Frame each as a GM move or scene hook, not exposition
- The best ripples feel like coincidence until they don't — avoid being too on-the-nose

Return ONLY valid JSON:
{
  "ripples": [
    {
      "title": "Short name",
      "description": "1-2 sentences describing what happens in play",
      "gmMove": "Which GM move this expresses (e.g. Foreshadow a Threat)",
      "linkedPC": "PC name or null",
      "linkedFaction": "Faction name or null"
    }
  ]
}`;

function SecretsTab({ state, dispatch }) {
  const { useState: useS, useEffect: useE } = React;
  const [apiKey, setApiKey] = useS(() => localStorage.getItem('gm_dashboard_apikey') || '');
  const [selectedId, setSelectedId] = useS(null);
  const [filterCat, setFilterCat] = useS('All');
  const [selected, setSelected] = useS([]);
  const [ripples, setRipples] = useS(null);
  const [loading, setLoading] = useS(false);
  const [loadingMsg, setLoadingMsg] = useS('');
  const [error, setError] = useS('');

  const campaign = getActiveCampaign(state);
  const secrets = campaign.secrets || [];

  useE(() => { setSelectedId(null); setSelected([]); setRipples(null); }, [state.activeCampaignId]);

  const filtered = filterCat === 'All' ? secrets : secrets.filter(s => s.category === filterCat);
  const selectedSecret = secrets.find(s => s.id === selectedId);

  const upd = (id, patch) => dispatch({ type: 'UPD_SECRET', id, patch });
  const del = (id) => { dispatch({ type: 'DEL_SECRET', id }); setSelectedId(null); };
  const add = () => {
    dispatch({ type: 'ADD_SECRET' });
    setTimeout(() => {
      const c = getActiveCampaign(state);
      const newest = (c.secrets || []).slice(-1)[0];
      if (newest) setSelectedId(newest.id);
    }, 50);
  };

  const toggleSelectForRipple = (id) => {
    setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  };

  const generateRipple = async () => {
    if (!apiKey.trim() || selected.length === 0) return;
    setLoading(true); setError(''); setRipples(null);
    let i = 0;
    const t = setInterval(() => { setLoadingMsg(AI_LOADING_MSGS[i++ % AI_LOADING_MSGS.length]); }, 1800);
    const selectedSecrets = secrets.filter(s => selected.includes(s.id));
    const ctx = buildCampaignContext(state);
    const userMsg = `Campaign context:\n${JSON.stringify(ctx, null, 2)}\n\nSecrets to ripple from:\n${selectedSecrets.map(s => `[${s.category}] ${s.title}: ${s.body}`).join('\n\n')}`;
    try {
      const result = await callAI(apiKey, RIPPLE_SYSTEM_PROMPT, userMsg, 600);
      setRipples(result.ripples || []);
    } catch(e) {
      setError(e.message || 'AI call failed.');
    } finally {
      setLoading(false);
      clearInterval(t);
    }
  };

  return (
    <div style={{ display:'flex', height:'100%', overflow:'hidden' }}>
      {/* Left: Registry */}
      <div style={{ width:260, background:'#070f1c', borderRight:'1px solid #1e2d40', display:'flex', flexDirection:'column', flexShrink:0 }}>
        <div style={{ padding:'12px 16px', borderBottom:'1px solid #1e2d40' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
            <span style={{ fontSize:11, fontWeight:700, letterSpacing:'0.1em', color:'#6b7280', textTransform:'uppercase' }}>Secrets</span>
            <Btn onClick={add} variant="primary" style={{ fontSize:11, padding:'3px 10px' }}>+ Add</Btn>
          </div>
          <select value={filterCat} onChange={e => setFilterCat(e.target.value)} style={{ width:'100%', fontSize:11 }}>
            <option>All</option>
            {SECRET_CATEGORIES.map(c => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="scrollable" style={{ flex:1 }}>
          {filtered.length === 0 && <div style={{ padding:16, color:'#374151', fontSize:12 }}>No secrets in this category.</div>}
          {filtered.map(s => {
            const st = SECRET_STATUSES.find(x => x.value === s.status) || SECRET_STATUSES[0];
            return (
              <div key={s.id}
                onClick={() => setSelectedId(s.id)}
                style={{ padding:'10px 16px', cursor:'pointer', borderLeft: selectedId===s.id ? '3px solid #f59e0b' : '3px solid transparent',
                  background: selectedId===s.id ? '#0c1f35' : 'transparent', display:'flex', alignItems:'flex-start', gap:8 }}>
                <input type="checkbox" checked={selected.includes(s.id)}
                  onChange={() => toggleSelectForRipple(s.id)}
                  onClick={e => e.stopPropagation()}
                  style={{ marginTop:2, flexShrink:0 }} />
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:2 }}>
                    <span style={{ width:6, height:6, borderRadius:'50%', background:st.color, flexShrink:0 }} />
                    <span style={{ fontSize:10, color:'#4b5563', textTransform:'uppercase', letterSpacing:'0.05em', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{s.category}</span>
                  </div>
                  <div style={{ fontSize:12, fontWeight:600, color: selectedId===s.id ? '#f59e0b' : '#e5e7eb', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                    {s.title || '(Untitled)'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {/* Ripple generator controls */}
        <div style={{ padding:'12px 16px', borderTop:'1px solid #1e2d40' }}>
          {selected.length > 0 && (
            <Btn onClick={generateRipple} variant="primary" style={{ width:'100%', marginBottom:8, opacity: loading ? 0.5 : 1 }}>
              {loading ? (loadingMsg || 'Generating…') : `Generate Ripple (${selected.length})`}
            </Btn>
          )}
          {selected.length > 0 && <Btn onClick={() => setSelected([])} style={{ width:'100%', fontSize:11 }}>Clear Selection</Btn>}
        </div>
      </div>

      {/* Right: Detail / Ripples */}
      <div className="scrollable" style={{ flex:1, padding:24 }}>
        <ApiKeyPanel apiKey={apiKey} onSave={setApiKey} />

        {error && <div style={{ color:'#ef4444', fontSize:12, marginBottom:12 }}>{error}</div>}

        {ripples && ripples.length > 0 && (
          <div style={{ marginBottom:24 }}>
            <div style={{ fontSize:11, fontWeight:700, letterSpacing:'0.1em', color:'#f59e0b', textTransform:'uppercase', marginBottom:12 }}>Generated Ripples</div>
            {ripples.map((r, i) => (
              <div key={i} style={{ background:'#0c1f0c', border:'1px solid #166534', borderRadius:8, padding:14, marginBottom:10 }}>
                <div style={{ fontWeight:700, color:'#4ade80', marginBottom:4 }}>{r.title}</div>
                <div style={{ fontSize:13, color:'#9ca3af', lineHeight:1.6, marginBottom:8 }}>{r.description}</div>
                <div style={{ display:'flex', gap:12, fontSize:11, color:'#374151' }}>
                  <span>GM Move: <strong style={{ color:'#6b7280' }}>{r.gmMove}</strong></span>
                  {r.linkedPC && <span>PC: <strong style={{ color:'#6b7280' }}>{r.linkedPC}</strong></span>}
                  {r.linkedFaction && <span>Faction: <strong style={{ color:'#6b7280' }}>{r.linkedFaction}</strong></span>}
                </div>
              </div>
            ))}
            <Btn onClick={() => setRipples(null)} style={{ fontSize:11 }}>Dismiss Ripples</Btn>
          </div>
        )}

        {selectedSecret ? (
          <SecretEditor secret={selectedSecret} onUpdate={(patch) => upd(selectedSecret.id, patch)} onDelete={() => del(selectedSecret.id)} />
        ) : (
          <div style={{ color:'#4b5563', fontSize:14, textAlign:'center', marginTop:32 }}>
            <div style={{ fontSize:32, marginBottom:12 }}>🔒</div>
            Select a secret to edit, or check secrets to generate ripples.
          </div>
        )}
      </div>
    </div>
  );
}

function SecretEditor({ secret, onUpdate, onDelete }) {
  const { useState: useS } = React;
  const st = SECRET_STATUSES.find(x => x.value === secret.status) || SECRET_STATUSES[0];

  return (
    <div style={{ maxWidth:600 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16 }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <span style={{ width:8, height:8, borderRadius:'50%', background:st.color }} />
          <span style={{ fontSize:11, fontWeight:700, letterSpacing:'0.1em', color:st.color, textTransform:'uppercase' }}>{st.label}</span>
        </div>
        <Btn onClick={onDelete} variant="danger" style={{ fontSize:11 }}>Delete</Btn>
      </div>

      <Field label="Title">
        <input value={secret.title} onChange={e => onUpdate({ title: e.target.value })} style={{ width:'100%' }} placeholder="Secret title" />
      </Field>

      <Field label="Category">
        <select value={secret.category} onChange={e => onUpdate({ category: e.target.value })} style={{ width:'100%' }}>
          {SECRET_CATEGORIES.map(c => <option key={c}>{c}</option>)}
        </select>
      </Field>

      <Field label="Body">
        <textarea value={secret.body} onChange={e => onUpdate({ body: e.target.value })} rows={6}
          style={{ width:'100%', resize:'vertical' }} placeholder="The full secret…" />
      </Field>

      <Field label="Linked To">
        <input value={secret.linkedTo} onChange={e => onUpdate({ linkedTo: e.target.value })}
          style={{ width:'100%' }} placeholder="NPC, Faction, or PC name" />
      </Field>

      <Field label="Status">
        <div style={{ display:'flex', gap:8 }}>
          {SECRET_STATUSES.map(s => (
            <button key={s.value} onClick={() => onUpdate({ status: s.value })}
              style={{ padding:'5px 14px', borderRadius:4, fontSize:12, fontWeight:600, cursor:'pointer',
                background: secret.status === s.value ? s.color + '22' : '#1f2937',
                border: `1px solid ${secret.status === s.value ? s.color : '#374151'}`,
                color: secret.status === s.value ? s.color : '#6b7280' }}>
              {s.label}
            </button>
          ))}
        </div>
      </Field>
    </div>
  );
}
