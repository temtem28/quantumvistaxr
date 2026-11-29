import { useState, type FormEvent } from 'react';
import type { Project } from '../types';
import { submitLead } from '../lib/data';

export function LeadForm({ project, preset, onCancel }: { project: Project; preset: string; onCancel: () => void }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const consent = f.get('consent') === 'on';
    if (!consent) {
      setState('error');
      setError('Please tick the consent box so we can contact you.');
      return;
    }
    setState('sending');
    try {
      await submitLead({
        project_id: project.id ?? null,
        name: String(f.get('name') ?? '').trim(),
        email: String(f.get('email') ?? '').trim(),
        whatsapp: String(f.get('whatsapp') ?? '').trim(),
        message: String(f.get('message') ?? '').trim(),
        consent,
      });
      setState('sent');
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : 'Could not send. Please try again.');
    }
  }

  if (state === 'sent') {
    return <div className="note ok" role="status"><b aria-hidden="true">✓</b><span>Thank you. We will contact you about {project.name}.</span></div>;
  }

  return (
    <form className="lead" onSubmit={onSubmit} noValidate={false}>
      <h3>Enquire about {project.name}</h3>
      <label>Name<input name="name" required autoComplete="name" /></label>
      <label>Email<input name="email" type="email" required autoComplete="email" /></label>
      <label>WhatsApp<input name="whatsapp" type="tel" inputMode="tel" placeholder="+60 12 345 6789" autoComplete="tel" /></label>
      <label>Message<textarea name="message" rows={3} defaultValue={preset} /></label>
      <label className="consent">
        <input type="checkbox" name="consent" required />
        <span>
          I consent to KL Skyline Timeline processing my personal data to respond to this enquiry and to share it with
          the developer or agent for this project, under Malaysia's Personal Data Protection Act 2010 (PDPA). I can
          withdraw consent or ask for my data to be deleted at any time.
        </span>
      </label>
      {state === 'error' && <p className="err" role="alert">{error}</p>}
      <div className="row">
        <button type="submit" className="cta" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send enquiry'}</button>
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
