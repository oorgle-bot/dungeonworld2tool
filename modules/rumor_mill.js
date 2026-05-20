// ── Living Rumor Mill Panel ─────────────────────────────────────────────────

const RUMOR_SYSTEM_PROMPT = `You are a social dynamics assistant for DW2 campaign "The Great Undoing". Given a party action and the current campaign context, generate 3 versions of how this event spreads as a rumor through different social layers.

Make each rumor feel like it came from that specific source: street gossip is awed and distorted, intelligence is clinical, faction insiders are specific and paranoid.

Return ONLY valid JSON:
{
  "event": "The event as given",
  "rumors": [
    {
      "source": "Jackson Depths street level",
      "rumor": "What the street says",
      "tone": "Awed, slightly exaggerated",
      "spreadTo": ["faction or character name", "another contact"]
    },
    {
      "source": "NYPD intelligence",
      "rumor": "Clinical intelligence report version",
      "tone": "Clinical, alarming",
      "spreadTo": ["who receives this"]
    },
    {
      "source": "Undercurrent internal",
      "rumor": "Cold, specific insider version",
      "tone": "Cold, specific, watching",
      "spreadTo": ["who this reaches"]
    }
  ],
  "reputationSuggestions": [
    { "pc": "PC name", "faction": "faction seeing them differently", "description": "one-line rep update" }
  ]
}`;

const RUMOR_STATUSES = [
  { value: 'active',     label: 'Active',     color: '#9ca3af' },
  { value: 'in_play',    label: 'In Play',    color: '#f59e0b' },
  { value: 'persistent', label: 'Persistent', color: '#60a5fa' },
  { value: 'expired',    label: 'Expired',    color: '#374151' },
];

function RumorMillPanel({ state, dispatch }) {
  const { useState: useS, useEffect: useE } = React;
  const [apiKey, setApiKey] = useS(() => localStorage.getItem('gm_dashboard_apikey') || '');
  const [event, setEvent] = useS('');
  const [loading, setLoading] = useS(false);
  const [loadingMsg, setLoadingMsg] = useS('');
  const [error, setError] = useS('');
  const [pendingRumors, setPendingRumors] = useS(null);
  const [showRep, setShowRep] = useS(false);

  const campaign = getActiveCampaign(state);
  const rumors = campaign.rumors || [];
  const reputation = campaign.reputation || {};
  const pcs = campaign.characters || [];
  const sessionNumber = (campaign.debriefs || []).length + 1;

  useE(() => { setPendingRumors(null); setEvent(''); setShowRep(false); }, [state.activeCampaignId]);

  const generateRumors = async () => {
    if (!apiKey.trim() || !event.trim() || loading) return;
    setLoading(true); setError(''); setPendingRumors(null);
    let i = 0;
    const t = setInterval(() => { setLoadingMsg(AI_LOADING_MSGS[i++ % AI_LOADING_MSGS.length]); }, 1800);
    const ctx = buildCampaignContext(state);
    const userMsg = `Campaign context:\n${JSON.stringify(ctx, null, 2)}\n\nParty action to generate rumors from:\n${event}`;
    try {
      const result = await callAI(apiKey, RUMOR_SYSTEM_PROMPT, userMsg, 800);
      setPendingRumors(result);
    } catch(e) {
      setError(e.message || 'AI call failed.');
    } finally {
      setLoading(false);
      clearInterval(t);
    }
  };

  const saveRumors = () => {
    if (!pendingRumors) return;
    const rumor = {
      id: uid(), event: pendingRumors.event, rumors: pendingRumors.rumors,
      sessionId: sessionNumber, status: 'active',
    };
    dispatch({ type: 'ADD_RUMOR', rumor });
    // Apply reputation suggestions if GM accepts
    (pendingRumors.reputationSuggestions || []).forEach(s => {
      const pc = pcs.find(c => c.name.toLowerCase() === s.pc.toLowerCase());
      if (pc) {
        const existing = reputation[pc.id] || [];
        const updated = [...existing.filter(r => r.faction !== s.faction), { faction: s.faction, description: s.description, sessionId: sessionNumber }];
        dispatch({ type: 'UPD_REPUTATION', pcId: pc.id, entries: updated });
      }
    });
    setPendingRumors(null);
    setEvent('');
  };

  const updRumor = (id, patch) => dispatch({ type: 'UPD_RUMOR', id, patch });

  const grouped = rumors.reduce((acc, r) => {
    const key = `Session ${r.sessionId}`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(r);
    return acc;
  }, {});

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
        <span style={{ fontSize:11, fontWeight:700, letterSpacing:'0.1em', color:'#6b7280', textTransform:'uppercase' }}>Living Rumor Mill</span>
        <Btn onClick={() => setShowRep(r => !r)} style={{ fontSize:11 }}>{showRep ? 'Show Rumors' : 'Show Reputation'}</Btn>
      </div>

      {!showRep && (
        <>
          {/* Generate Rumor */}
          <div style={{ display:'flex', gap:8 }}>
            <input value={event} onChange={e => setEvent(e.target.value)}
              onKeyDown={e => e.key==='Enter' && generateRumors()}
              placeholder="Describe a party action to spread as rumor…"
              style={{ flex:1 }} />
            <Btn onClick={generateRumors} variant="primary" style={{ opacity: loading ? 0.5 : 1, flexShrink:0 }}>
              {loading ? (loadingMsg || '…') : 'Generate'}
            </Btn>
          </div>
          {error && <div style={{ color:'#ef4444', fontSize:12 }}>{error}</div>}

          {pendingRumors && (
            <div style={{ background:'#07140f', border:'1px solid #166534', borderRadius:8, padding:14 }}>
              <div style={{ fontSize:11, fontWeight:700, color:'#4ade80', textTransform:'uppercase', letterSpacing:'0.1em', marginBottom:10 }}>Preview — {pendingRumors.event}</div>
              {(pendingRumors.rumors||[]).map((r,i) => (
                <div key={i} style={{ marginBottom:10, paddingBottom:10, borderBottom:'1px solid #166534' }}>
                  <div style={{ fontSize:11, fontWeight:700, color:'#6b7280', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:4 }}>{r.source}</div>
                  <div style={{ fontSize:13, color:'#d1d5db', marginBottom:4, fontStyle:'italic' }}>"{r.rumor}"</div>
                  <div style={{ fontSize:11, color:'#374151' }}>Tone: {r.tone} · Spreads to: {(r.spreadTo||[]).join(', ')}</div>
                </div>
              ))}
              {(pendingRumors.reputationSuggestions||[]).length > 0 && (
                <div style={{ marginTop:8, paddingTop:8, borderTop:'1px solid #166534' }}>
                  <div style={{ fontSize:11, color:'#4b5563', marginBottom:4 }}>Rep updates included:</div>
                  {pendingRumors.reputationSuggestions.map((s,i) => (
                    <div key={i} style={{ fontSize:12, color:'#6b7280' }}>{s.pc} / {s.faction}: {s.description}</div>
                  ))}
                </div>
              )}
              <div style={{ display:'flex', gap:8, marginTop:10 }}>
                <Btn onClick={saveRumors} variant="primary" style={{ fontSize:11 }}>Save to Feed</Btn>
                <Btn onClick={() => setPendingRumors(null)} style={{ fontSize:11 }}>Discard</Btn>
              </div>
            </div>
          )}

          {/* Rumor feed grouped by session */}
          {Object.keys(grouped).reverse().map(sessionKey => (
            <div key={sessionKey}>
              <div style={{ fontSize:11, fontWeight:700, letterSpacing:'0.1em', color:'#374151', textTransform:'uppercase', marginBottom:6 }}>{sessionKey}</div>
              {grouped[sessionKey].map(rumorGroup => (
                <RumorGroupCard key={rumorGroup.id} group={rumorGroup} onUpdate={(p) => updRumor(rumorGroup.id, p)} />
              ))}
            </div>
          ))}

          {rumors.length === 0 && !pendingRumors && (
            <div style={{ color:'#374151', fontSize:12, textAlign:'center', padding:24 }}>No rumors yet. Describe a party action above and generate your first rumor.</div>
          )}
        </>
      )}

      {showRep && (
        <ReputationPanel pcs={pcs} reputation={reputation} dispatch={dispatch} sessionNumber={sessionNumber} />
      )}
    </div>
  );
}

function RumorGroupCard({ group, onUpdate }) {
  const { useState: useS } = React;
  const [open, setOpen] = useS(false);
  const st = RUMOR_STATUSES.find(s => s.value === group.status) || RUMOR_STATUSES[0];

  return (
    <div style={{ background:'#070f1c', border:'1px solid #1e2d40', borderRadius:6, marginBottom:8, overflow:'hidden' }}>
      <div onClick={() => setOpen(o => !o)} style={{ padding:'10px 14px', cursor:'pointer', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
        <div>
          <span style={{ width:6, height:6, borderRadius:'50%', background:st.color, display:'inline-block', marginRight:8 }} />
          <span style={{ fontSize:13, color:'#e5e7eb' }}>{group.event}</span>
        </div>
        <span style={{ color:'#4b5563', fontSize:11 }}>{open ? '▲' : '▼'}</span>
      </div>
      {open && (
        <div style={{ padding:'0 14px 14px', borderTop:'1px solid #0f172a' }}>
          {(group.rumors||[]).map((r,i) => (
            <div key={i} style={{ marginBottom:8, paddingBottom:8, borderBottom:'1px solid #0f172a' }}>
              <div style={{ fontSize:11, fontWeight:700, color:'#4b5563', textTransform:'uppercase', marginBottom:2 }}>{r.source}</div>
              <div style={{ fontSize:12, color:'#9ca3af', fontStyle:'italic' }}>"{r.rumor}"</div>
            </div>
          ))}
          <div style={{ display:'flex', gap:6, marginTop:8, flexWrap:'wrap' }}>
            {RUMOR_STATUSES.map(s => (
              <button key={s.value} onClick={() => onUpdate({ status: s.value })}
                style={{ padding:'3px 10px', borderRadius:4, fontSize:11, fontWeight:600, cursor:'pointer',
                  background: group.status===s.value ? s.color+'22' : '#1f2937',
                  border:`1px solid ${group.status===s.value ? s.color : '#374151'}`,
                  color: group.status===s.value ? s.color : '#4b5563' }}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ReputationPanel({ pcs, reputation, dispatch, sessionNumber }) {
  if (pcs.length === 0) return <div style={{ color:'#374151', fontSize:12, textAlign:'center', padding:24 }}>No PCs yet.</div>;

  const addEntry = (pcId) => {
    const faction = window.prompt('Faction name:');
    if (!faction) return;
    const description = window.prompt('How does this faction see this PC now?');
    if (!description) return;
    const existing = reputation[pcId] || [];
    dispatch({ type: 'UPD_REPUTATION', pcId, entries: [...existing, { faction, description, sessionId: sessionNumber }] });
  };

  const removeEntry = (pcId, idx) => {
    const existing = reputation[pcId] || [];
    dispatch({ type: 'UPD_REPUTATION', pcId, entries: existing.filter((_,i) => i !== idx) });
  };

  return (
    <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(220px, 1fr))', gap:12 }}>
      {pcs.map(pc => {
        const entries = reputation[pc.id] || [];
        return (
          <div key={pc.id} style={{ background:'#070f1c', border:'1px solid #1e2d40', borderRadius:8, padding:14 }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 }}>
              <span style={{ fontWeight:700, color:'#f59e0b', fontSize:13 }}>{pc.name || '(Unnamed)'}</span>
              <Btn onClick={() => addEntry(pc.id)} style={{ fontSize:10, padding:'2px 8px' }}>+ Rep</Btn>
            </div>
            {entries.length === 0 && <div style={{ fontSize:11, color:'#374151' }}>No reputation entries yet.</div>}
            {entries.map((e, i) => (
              <div key={i} style={{ marginBottom:8, paddingBottom:8, borderBottom:'1px solid #0f172a', display:'flex', justifyContent:'space-between', gap:4 }}>
                <div>
                  <div style={{ fontSize:11, fontWeight:700, color:'#4b5563' }}>{e.faction}</div>
                  <div style={{ fontSize:12, color:'#9ca3af' }}>{e.description}</div>
                  <div style={{ fontSize:10, color:'#1e2d40' }}>Sess {e.sessionId}</div>
                </div>
                <button onClick={() => removeEntry(pc.id, i)} style={{ background:'none', border:'none', color:'#374151', cursor:'pointer', fontSize:12, flexShrink:0 }}>✕</button>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
