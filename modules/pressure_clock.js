// ── Pressure Clock Panel ────────────────────────────────────────────────────

const ADVANCE_ALL_PROMPT = `You are a GM assistant for DW2 campaign "The Great Undoing". Review the current campaign context and active threats. For each threat that should logically advance one segment given recent events, return a suggested advance.

Consider: what did the party do last session? What would each threat's actors naturally do in response? Which threats are most active right now?

Return ONLY valid JSON:
{
  "advances": [
    {
      "threat": "Threat name exactly as given",
      "segmentsFilled": 1,
      "reasoning": "1-2 sentences explaining why this threat advances now",
      "gmMove": "Which GM move this expresses",
      "inWorldEvent": "One sentence: a concrete in-world event the GM could describe"
    }
  ]
}

Only include threats that have a strong reason to advance. Not every threat needs to advance.`;

function PressureClockPanel({ state, dispatch }) {
  const { useState: useS, useEffect: useE } = React;
  const [apiKey, setApiKey] = useS(() => localStorage.getItem('gm_dashboard_apikey') || '');
  const [advances, setAdvances] = useS(null);
  const [loading, setLoading] = useS(false);
  const [loadingMsg, setLoadingMsg] = useS('');
  const [error, setError] = useS('');
  const [editingId, setEditingId] = useS(null);

  const campaign = getActiveCampaign(state);
  const threats = campaign.threats || [];
  const active = threats.filter(t => !t.resolved);
  const archived = threats.filter(t => t.resolved);

  useE(() => { setAdvances(null); setEditingId(null); }, [state.activeCampaignId]);

  const tick = (id, filled) => dispatch({ type: 'TICK_THREAT', id, filled });
  const upd = (id, patch) => dispatch({ type: 'UPD_THREAT', id, patch });
  const del = (id) => dispatch({ type: 'DEL_THREAT', id });
  const add = () => dispatch({ type: 'ADD_THREAT' });

  const devComplete = (t) => {
    const newDev = window.prompt('Next development (or leave blank to mark as complete goal):', t.development);
    if (newDev === null) return;
    upd(t.id, { development: newDev, filled: 0 });
  };

  const advanceAll = async () => {
    if (!apiKey.trim() || loading || active.length === 0) return;
    setLoading(true); setError(''); setAdvances(null);
    let i = 0;
    const t = setInterval(() => { setLoadingMsg(AI_LOADING_MSGS[i++ % AI_LOADING_MSGS.length]); }, 1800);
    const ctx = buildCampaignContext(state);
    const threatList = active.map(th => ({
      name: th.name, faction: th.faction, development: th.development,
      segments: th.segments, filled: th.filled, goal: th.goal,
    }));
    const userMsg = `Campaign context:\n${JSON.stringify(ctx, null, 2)}\n\nActive threats:\n${JSON.stringify(threatList, null, 2)}`;
    try {
      const result = await callAI(apiKey, ADVANCE_ALL_PROMPT, userMsg, 800);
      setAdvances(result.advances || []);
    } catch(e) {
      setError(e.message || 'AI call failed.');
    } finally {
      setLoading(false);
      clearInterval(t);
    }
  };

  const acceptAdvance = (adv) => {
    const threat = active.find(t => t.name === adv.threat);
    if (!threat) return;
    tick(threat.id, Math.min(threat.segments, threat.filled + adv.segmentsFilled));
    setAdvances(prev => prev.filter(a => a.threat !== adv.threat));
  };

  const rejectAdvance = (adv) => {
    setAdvances(prev => prev.filter(a => a.threat !== adv.threat));
  };

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
        <span style={{ fontSize:11, fontWeight:700, letterSpacing:'0.1em', color:'#6b7280', textTransform:'uppercase' }}>Pressure Clocks</span>
        <div style={{ display:'flex', gap:6 }}>
          <Btn onClick={add} style={{ fontSize:11 }}>+ Add Threat</Btn>
          <Btn onClick={advanceAll} variant="primary" style={{ fontSize:11, opacity: loading ? 0.5 : 1 }}>
            {loading ? (loadingMsg || 'Thinking…') : 'Advance All (AI)'}
          </Btn>
        </div>
      </div>

      {error && <div style={{ color:'#ef4444', fontSize:12 }}>{error}</div>}

      {advances && advances.length > 0 && (
        <div style={{ background:'#0c1f0c', border:'1px solid #166534', borderRadius:8, padding:14 }}>
          <div style={{ fontSize:11, fontWeight:700, color:'#4ade80', letterSpacing:'0.1em', textTransform:'uppercase', marginBottom:10 }}>Suggested Advances</div>
          {advances.map((adv, i) => (
            <div key={i} style={{ marginBottom:12, paddingBottom:12, borderBottom:'1px solid #166534' }}>
              <div style={{ fontWeight:700, color:'#f1f5f9', marginBottom:4 }}>{adv.threat} <span style={{ color:'#f59e0b' }}>+{adv.segmentsFilled}</span></div>
              <div style={{ fontSize:13, color:'#9ca3af', marginBottom:4 }}>{adv.reasoning}</div>
              <div style={{ fontSize:12, color:'#4b5563', marginBottom:6, fontStyle:'italic' }}>"{adv.inWorldEvent}"</div>
              <div style={{ display:'flex', gap:6 }}>
                <Btn onClick={() => acceptAdvance(adv)} variant="primary" style={{ fontSize:11 }}>Accept</Btn>
                <Btn onClick={() => rejectAdvance(adv)} style={{ fontSize:11 }}>Reject</Btn>
              </div>
            </div>
          ))}
        </div>
      )}

      {active.length === 0 && (
        <div style={{ color:'#374151', fontSize:12, textAlign:'center', padding:24 }}>No active threats. Click "+ Add Threat" to begin.</div>
      )}

      {active.map(t => (
        <ClockCard key={t.id} threat={t} editing={editingId===t.id}
          onEdit={() => setEditingId(editingId===t.id ? null : t.id)}
          onTick={(f) => tick(t.id, f)}
          onUpdate={(p) => upd(t.id, p)}
          onDevComplete={() => devComplete(t)}
          onResolve={() => upd(t.id, { resolved: true })}
          onDelete={() => del(t.id)}
        />
      ))}

      {archived.length > 0 && (
        <div style={{ marginTop:16 }}>
          <div style={{ fontSize:11, fontWeight:700, letterSpacing:'0.1em', color:'#374151', textTransform:'uppercase', marginBottom:8 }}>Archived</div>
          {archived.map(t => (
            <div key={t.id} style={{ background:'#070f1c', border:'1px solid #1e2d40', borderRadius:6, padding:'8px 14px', marginBottom:6, opacity:0.5, display:'flex', justifyContent:'space-between', alignItems:'center' }}>
              <span style={{ fontSize:13, color:'#4b5563' }}>{t.name}</span>
              <Btn onClick={() => upd(t.id, { resolved: false })} style={{ fontSize:10 }}>Restore</Btn>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ClockCard({ threat: t, editing, onEdit, onTick, onUpdate, onDevComplete, onResolve, onDelete }) {
  return (
    <div style={{ background:'#070f1c', border:'1px solid #1e2d40', borderRadius:8, overflow:'hidden' }}>
      <div style={{ padding:'12px 16px', display:'flex', alignItems:'center', gap:12 }}>
        <ClockDial segments={t.segments} filled={t.filled} onTick={onTick} />
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
            <span style={{ fontWeight:800, color:'#f1f5f9', fontSize:14 }}>{t.name || 'Unnamed Threat'}</span>
            {t.faction && <span style={{ fontSize:10, padding:'1px 6px', background:'#1f2937', border:'1px solid #374151', borderRadius:3, color:'#6b7280' }}>{t.faction}</span>}
          </div>
          <div style={{ fontSize:12, color:'#9ca3af' }}>{t.development || 'No development set'}</div>
        </div>
        <div style={{ display:'flex', gap:6, flexShrink:0 }}>
          <Btn onClick={onDevComplete} style={{ fontSize:10 }}>Dev Complete</Btn>
          <Btn onClick={onEdit} style={{ fontSize:10 }}>{editing ? 'Done' : 'Edit'}</Btn>
          <Btn onClick={onResolve} variant="primary" style={{ fontSize:10 }}>Resolve</Btn>
        </div>
      </div>
      {editing && (
        <div style={{ padding:'0 16px 14px', display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, borderTop:'1px solid #1e2d40', paddingTop:12 }}>
          <Field label="Threat Name">
            <input value={t.name} onChange={e => onUpdate({ name: e.target.value })} style={{ width:'100%' }} />
          </Field>
          <Field label="Faction">
            <input value={t.faction} onChange={e => onUpdate({ faction: e.target.value })} style={{ width:'100%' }} placeholder="Faction name" />
          </Field>
          <Field label="Segments">
            <div style={{ display:'flex', gap:6 }}>
              {[4,6].map(n => (
                <button key={n} onClick={() => onUpdate({ segments: n, filled: Math.min(t.filled, n) })}
                  style={{ padding:'3px 12px', borderRadius:4, fontSize:12, cursor:'pointer',
                    background: t.segments===n ? '#92400e' : '#1f2937',
                    border:`1px solid ${t.segments===n ? '#b45309' : '#374151'}`,
                    color: t.segments===n ? '#fef3c7' : '#6b7280' }}>
                  {n}
                </button>
              ))}
            </div>
          </Field>
          <Field label="">
            <Btn onClick={onDelete} variant="danger" style={{ fontSize:11 }}>Delete Threat</Btn>
          </Field>
          <Field label="Current Development" style={{ gridColumn:'1/-1' }}>
            <input value={t.development} onChange={e => onUpdate({ development: e.target.value })} style={{ width:'100%' }} />
          </Field>
          <Field label="Goal (end state)" style={{ gridColumn:'1/-1' }}>
            <input value={t.goal} onChange={e => onUpdate({ goal: e.target.value })} style={{ width:'100%' }} placeholder="What happens if all developments complete…" />
          </Field>
          <Field label="Next Reaction" style={{ gridColumn:'1/-1' }}>
            <input value={t.nextReaction} onChange={e => onUpdate({ nextReaction: e.target.value })} style={{ width:'100%' }} placeholder="What they do when PCs interfere…" />
          </Field>
        </div>
      )}
    </div>
  );
}

function ClockDial({ segments, filled, onTick }) {
  const size = 64;
  const cx = size / 2;
  const cy = size / 2;
  const r = 26;
  const gap = 0.06;

  const segPaths = [];
  for (let i = 0; i < segments; i++) {
    const startAngle = (2 * Math.PI * i / segments) - Math.PI / 2 + gap / 2;
    const endAngle = (2 * Math.PI * (i + 1) / segments) - Math.PI / 2 - gap / 2;
    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);
    const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
    const innerR = 12;
    const ix1 = cx + innerR * Math.cos(startAngle);
    const iy1 = cy + innerR * Math.sin(startAngle);
    const ix2 = cx + innerR * Math.cos(endAngle);
    const iy2 = cy + innerR * Math.sin(endAngle);
    const d = `M ${ix1} ${iy1} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} L ${ix2} ${iy2} A ${innerR} ${innerR} 0 ${largeArc} 0 ${ix1} ${iy1} Z`;
    segPaths.push({ d, filled: i < filled, idx: i });
  }

  return (
    <svg width={size} height={size} style={{ flexShrink:0, cursor:'pointer' }}>
      {segPaths.map(seg => (
        <path key={seg.idx} d={seg.d}
          fill={seg.filled ? '#f59e0b' : '#1f2937'}
          stroke="#070f1c" strokeWidth="1.5"
          onClick={() => onTick(seg.filled ? seg.idx : seg.idx + 1)}
        />
      ))}
      <text x={cx} y={cy+4} textAnchor="middle" fontSize="11" fontWeight="700"
        fill={filled >= segments ? '#ef4444' : '#6b7280'}>
        {filled}/{segments}
      </text>
    </svg>
  );
}
