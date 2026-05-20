// ── Post-Session Debrief Tab ────────────────────────────────────────────────

const DEBRIEF_STEPS = [
  { key: 'summary',     label: 'Session Summary',              prompt: 'In a few sentences, what happened this session? What was the big story beat?' },
  { key: 'combat',      label: 'Combat & Loot',                prompt: 'Were there any fights or dangerous encounters? Who fought? Who won? What was found or lost?' },
  { key: 'factions',    label: 'Faction Interactions',         prompt: 'Did the party interact with any factions? What happened? Did any faction gain or lose standing?' },
  { key: 'decisions',   label: 'Party Decisions',              prompt: 'What major decisions did the party make? Did they commit to anything, refuse anything, or leave something unresolved?' },
  { key: 'bonds',       label: 'Bonds, Conflicts & Relationships', prompt: "Did any PC's Conflict come up? Did relationships between PCs shift? Were any bonds formed or deepened?" },
  { key: 'xp',          label: 'XP & Advancement',            prompt: 'Who gained XP and why? Did anyone level up? What advancement did they take?' },
  { key: 'npcs',        label: 'Notable Encounters & New NPCs', prompt: 'Who did the party meet that was important? Any new NPCs, enemies, or allies worth remembering?' },
  { key: 'lore',        label: 'Lore & World Facts',           prompt: 'Was anything revealed about the world, the rift, factions, or history? Any lore the players now know?' },
  { key: 'hooks',       label: 'Current Goals & Hooks',        prompt: "Where did the session leave off? What are the party's stated or implied next goals? What hooks are dangling?" },
];

const DEBRIEF_SYSTEM_PROMPT = `You are a post-session assistant for a Dungeon World 2 (DW2) campaign called "The Great Undoing". The GM will give you answers to 9 debrief questions about what happened in the session. Extract and structure the information into a clean campaign record.

Return ONLY valid JSON matching this exact structure:
{
  "sessionTitle": "Short evocative title for this session",
  "sessionSummary": "2-3 sentence narrative summary",
  "combatLog": [
    { "encounter": "description", "outcome": "won/lost/fled/negotiated", "loot": "description or null" }
  ],
  "factionUpdates": [
    { "faction": "name", "change": "what shifted", "heatDelta": 0 }
  ],
  "pcUpdates": [
    { "pc": "name", "conflictActivated": false, "xpGained": 0, "storyBeat": "one-line description", "relationshipNotes": null }
  ],
  "newNPCs": [
    { "name": "name", "role": "one line", "faction": null, "hook": "one line" }
  ],
  "loreFacts": [],
  "openThreads": [],
  "worldStateChanges": "1-2 sentences: what is different about the world now"
}

No markdown fences, no preamble. Only valid JSON.`;

function DebriefTab({ state, dispatch }) {
  const { useState: useS, useEffect: useE, useRef: useR } = React;
  const [apiKey, setApiKey] = useS(() => localStorage.getItem('gm_dashboard_apikey') || '');
  const [step, setStep] = useS(0);
  const [answers, setAnswers] = useS({});
  const [loading, setLoading] = useS(false);
  const [loadingMsg, setLoadingMsg] = useS('');
  const [error, setError] = useS('');
  const [preview, setPreview] = useS(null);
  const [selectedId, setSelectedId] = useS(null);
  const [view, setView] = useS('list'); // 'list' | 'form' | 'preview' | 'record'
  const loadTimer = useR(null);

  const campaign = getActiveCampaign(state);
  const debriefs = campaign.debriefs || [];

  useE(() => { setSelectedId(null); setView('list'); setPreview(null); setStep(0); setAnswers({}); }, [state.activeCampaignId]);

  const startNew = () => { setStep(0); setAnswers({}); setPreview(null); setError(''); setView('form'); };

  const setAnswer = (key, val) => setAnswers(a => ({ ...a, [key]: val }));

  const rotateMsgs = () => {
    let i = 0;
    loadTimer.current = setInterval(() => {
      setLoadingMsg(AI_LOADING_MSGS[i % AI_LOADING_MSGS.length]);
      i++;
    }, 1800);
  };

  const submit = async () => {
    if (!apiKey.trim()) { setError('API key required.'); return; }
    setLoading(true); setError(''); setView('form');
    rotateMsgs();
    const userMsg = DEBRIEF_STEPS.map(s =>
      `${s.label}:\n${answers[s.key] || '(no answer)'}`
    ).join('\n\n');
    const ctx = buildCampaignContext(state);
    const sys = `${DEBRIEF_SYSTEM_PROMPT}\n\nCampaign context:\n${JSON.stringify(ctx, null, 2)}`;
    try {
      const result = await callAI(apiKey, sys, userMsg, 2000);
      setPreview(result);
      setView('preview');
    } catch(e) {
      setError(e.message || 'AI call failed. Check your API key and try again.');
    } finally {
      setLoading(false);
      clearInterval(loadTimer.current);
    }
  };

  const confirmSave = () => {
    if (!preview) return;
    const campaign = getActiveCampaign(state);
    const sessionNumber = (campaign.debriefs || []).length + 1;
    const debrief = { id: uid(), sessionNumber, timestamp: Date.now(), ...preview, rawAnswers: answers };

    dispatch({ type: 'ADD_DEBRIEF', debrief });

    // Apply faction heat deltas
    (preview.factionUpdates || []).forEach(fu => {
      if (fu.heatDelta) {
        const faction = state.factions.find(f => f.name.toLowerCase() === fu.faction.toLowerCase());
        if (faction) dispatch({ type: 'APPLY_HEAT_DELTA', id: faction.id, delta: fu.heatDelta });
      }
    });

    // Add new NPCs as drafts
    (preview.newNPCs || []).forEach(n => {
      dispatch({ type: 'ADD_NPC_WITH_DATA', data: { name: n.name, role: n.role, faction: n.faction || '', hook: n.hook, secret: '', draft: true } });
    });

    // Append story beats to PCs
    (preview.pcUpdates || []).forEach(pu => {
      const pc = (getActiveCampaign(state).characters || []).find(c => c.name.toLowerCase() === pu.pc.toLowerCase());
      if (pc && pu.storyBeat) {
        const beat = { id: uid(), text: pu.storyBeat, ts: new Date().toLocaleDateString() };
        dispatch({ type: 'UPD_CHAR', id: pc.id, patch: { storyBeats: [...(pc.storyBeats || []), beat] } });
      }
    });

    setSelectedId(debrief.id);
    setView('list');
    setPreview(null);
    setStep(0);
    setAnswers({});
  };

  const selectedDebrief = debriefs.find(d => d.id === selectedId);

  return (
    <div style={{ display:'flex', height:'100%', overflow:'hidden' }}>
      {/* Sidebar */}
      <div style={{ width:220, background:'#070f1c', borderRight:'1px solid #1e2d40', display:'flex', flexDirection:'column', flexShrink:0 }}>
        <div style={{ padding:'12px 16px', borderBottom:'1px solid #1e2d40', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <span style={{ fontSize:11, fontWeight:700, letterSpacing:'0.1em', color:'#6b7280', textTransform:'uppercase' }}>Sessions</span>
          <Btn onClick={startNew} variant="primary" style={{ fontSize:11, padding:'3px 10px' }}>+ New</Btn>
        </div>
        <div className="scrollable" style={{ flex:1 }}>
          {debriefs.length === 0 && (
            <div style={{ padding:16, color:'#374151', fontSize:12 }}>No debriefs yet. Run a session and come back.</div>
          )}
          {[...debriefs].reverse().map(d => (
            <button key={d.id} onClick={() => { setSelectedId(d.id); setView('list'); }}
              style={{ width:'100%', padding:'10px 16px', background: selectedId===d.id ? '#0c1f35' : 'transparent',
                border:'none', borderLeft: selectedId===d.id ? '3px solid #f59e0b' : '3px solid transparent',
                textAlign:'left', cursor:'pointer', color: selectedId===d.id ? '#f59e0b' : '#9ca3af' }}>
              <div style={{ fontSize:12, fontWeight:700 }}>Session {d.sessionNumber}</div>
              <div style={{ fontSize:11, color:'#4b5563', marginTop:2, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{d.sessionTitle || '—'}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Main Panel */}
      <div className="scrollable" style={{ flex:1, padding:24 }}>
        <ApiKeyPanel apiKey={apiKey} onSave={setApiKey} />

        {view === 'list' && !selectedDebrief && (
          <div style={{ color:'#4b5563', fontSize:14, marginTop:24, textAlign:'center' }}>
            <div style={{ fontSize:32, marginBottom:12 }}>📋</div>
            Select a session from the sidebar or start a new debrief.
          </div>
        )}

        {view === 'list' && selectedDebrief && (
          <DebriefRecord debrief={selectedDebrief} />
        )}

        {view === 'form' && (
          <DebriefForm
            step={step} steps={DEBRIEF_STEPS} answers={answers}
            onAnswer={setAnswer} onNext={() => setStep(s => s+1)} onBack={() => setStep(s => s-1)}
            onSubmit={submit} loading={loading} loadingMsg={loadingMsg} error={error}
          />
        )}

        {view === 'preview' && preview && (
          <DebriefPreview preview={preview} sessionNumber={debriefs.length + 1}
            onConfirm={confirmSave} onEdit={() => setView('form')} />
        )}
      </div>
    </div>
  );
}

function DebriefForm({ step, steps, answers, onAnswer, onNext, onBack, onSubmit, loading, loadingMsg, error }) {
  const s = steps[step];
  const isLast = step === steps.length - 1;
  return (
    <div style={{ maxWidth:640 }}>
      <div style={{ marginBottom:16, display:'flex', alignItems:'center', gap:8 }}>
        {steps.map((_, i) => (
          <div key={i} style={{ width:24, height:4, borderRadius:2, background: i <= step ? '#f59e0b' : '#1f2937' }} />
        ))}
        <span style={{ fontSize:11, color:'#4b5563', marginLeft:4 }}>{step+1} / {steps.length}</span>
      </div>
      <div style={{ fontSize:11, fontWeight:700, letterSpacing:'0.1em', color:'#f59e0b', textTransform:'uppercase', marginBottom:6 }}>{s.label}</div>
      <div style={{ fontSize:14, color:'#9ca3af', marginBottom:12 }}>{s.prompt}</div>
      <textarea
        value={answers[s.key] || ''}
        onChange={e => onAnswer(s.key, e.target.value)}
        rows={6}
        style={{ width:'100%', resize:'vertical', fontSize:13, lineHeight:1.6 }}
        placeholder="Your answer…"
        autoFocus
      />
      {error && <div style={{ color:'#ef4444', fontSize:12, marginTop:8 }}>{error}</div>}
      <div style={{ display:'flex', gap:8, marginTop:12 }}>
        {step > 0 && <Btn onClick={onBack}>← Back</Btn>}
        {!isLast && <Btn onClick={onNext} variant="primary">Next →</Btn>}
        {isLast && <Btn onClick={onSubmit} variant="primary" style={{ opacity: loading ? 0.5 : 1 }}>
          {loading ? (loadingMsg || 'Processing…') : 'Process Session →'}
        </Btn>}
      </div>
    </div>
  );
}

function DebriefPreview({ preview, sessionNumber, onConfirm, onEdit }) {
  return (
    <div style={{ maxWidth:720 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:16 }}>
        <div>
          <div style={{ fontSize:11, color:'#f59e0b', fontWeight:700, letterSpacing:'0.1em', textTransform:'uppercase' }}>Session {sessionNumber} — Preview</div>
          <div style={{ fontSize:22, fontWeight:800, color:'#f1f5f9', marginTop:4 }}>{preview.sessionTitle}</div>
        </div>
        <div style={{ display:'flex', gap:8 }}>
          <Btn onClick={onEdit}>← Edit</Btn>
          <Btn onClick={onConfirm} variant="primary">Confirm & Save</Btn>
        </div>
      </div>
      <div style={{ background:'#070f1c', border:'1px solid #1e2d40', borderRadius:8, padding:16, marginBottom:12, color:'#9ca3af', fontSize:14, lineHeight:1.6 }}>
        {preview.sessionSummary}
      </div>
      {preview.worldStateChanges && (
        <div style={{ background:'#0c1f0c', border:'1px solid #166534', borderRadius:6, padding:12, marginBottom:12, fontSize:13, color:'#86efac' }}>
          <strong style={{ color:'#4ade80' }}>World Change: </strong>{preview.worldStateChanges}
        </div>
      )}
      <DebriefSection title="Open Threads" items={preview.openThreads} color="#f59e0b" />
      <DebriefSection title="Lore Facts" items={preview.loreFacts} color="#60a5fa" />
      {(preview.factionUpdates||[]).length > 0 && (
        <Section title="Faction Updates" defaultOpen>
          {preview.factionUpdates.map((f,i) => (
            <div key={i} style={{ display:'flex', justifyContent:'space-between', padding:'6px 0', borderBottom:'1px solid #1e2d40', fontSize:13 }}>
              <span style={{ color:'#e5e7eb' }}>{f.faction}: <span style={{ color:'#9ca3af' }}>{f.change}</span></span>
              {f.heatDelta !== 0 && <span style={{ color: f.heatDelta > 0 ? '#ef4444' : '#10b981', fontWeight:700 }}>{f.heatDelta > 0 ? '+' : ''}{f.heatDelta} heat</span>}
            </div>
          ))}
        </Section>
      )}
      {(preview.newNPCs||[]).length > 0 && (
        <Section title="New NPCs (will be added as drafts)" defaultOpen>
          {preview.newNPCs.map((n,i) => (
            <div key={i} style={{ padding:'6px 0', borderBottom:'1px solid #1e2d40', fontSize:13 }}>
              <strong style={{ color:'#f59e0b' }}>{n.name}</strong> <span style={{ color:'#6b7280' }}>— {n.role}</span>
              {n.hook && <span style={{ color:'#9ca3af' }}> · {n.hook}</span>}
            </div>
          ))}
        </Section>
      )}
    </div>
  );
}

function DebriefSection({ title, items, color }) {
  if (!items || items.length === 0) return null;
  return (
    <Section title={title} defaultOpen>
      {items.map((item, i) => (
        <div key={i} style={{ padding:'5px 0', borderBottom:'1px solid #0f1a24', fontSize:13, color:'#9ca3af' }}>
          <span style={{ color, marginRight:8 }}>→</span>{item}
        </div>
      ))}
    </Section>
  );
}

function DebriefRecord({ debrief }) {
  return (
    <div style={{ maxWidth:720 }}>
      <div style={{ marginBottom:16 }}>
        <div style={{ fontSize:11, color:'#f59e0b', fontWeight:700, letterSpacing:'0.1em', textTransform:'uppercase' }}>Session {debrief.sessionNumber}</div>
        <div style={{ fontSize:22, fontWeight:800, color:'#f1f5f9', marginTop:4 }}>{debrief.sessionTitle}</div>
        <div style={{ fontSize:11, color:'#374151', marginTop:4 }}>{new Date(debrief.timestamp).toLocaleDateString()}</div>
      </div>
      <div style={{ background:'#070f1c', border:'1px solid #1e2d40', borderRadius:8, padding:16, marginBottom:12, color:'#9ca3af', fontSize:14, lineHeight:1.6 }}>
        {debrief.sessionSummary}
      </div>
      {debrief.worldStateChanges && (
        <div style={{ background:'#0c1f0c', border:'1px solid #166534', borderRadius:6, padding:12, marginBottom:12, fontSize:13, color:'#86efac' }}>
          <strong style={{ color:'#4ade80' }}>World Change: </strong>{debrief.worldStateChanges}
        </div>
      )}
      <DebriefSection title="Open Threads" items={debrief.openThreads} color="#f59e0b" />
      <DebriefSection title="Lore Facts" items={debrief.loreFacts} color="#60a5fa" />
    </div>
  );
}
