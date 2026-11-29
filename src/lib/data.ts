import type { Landmark, Project } from '../types';
import seed from '../data/seed.generated.json';
import { supabase } from './supabase';

export interface Dataset {
  projects: Project[];
  landmarks: Landmark[];
  mode: 'live' | 'demo';
}

const landmarks = seed.landmarks as unknown as Landmark[];

export async function loadDataset(): Promise<Dataset> {
  if (!supabase) return { projects: seed.projects as unknown as Project[], landmarks, mode: 'demo' };
  const { data, error } = await supabase
    .from('projects')
    .select('*, sources:project_sources(*), date_history:project_date_history(*)')
    .order('name');
  if (error) throw error;
  return { projects: (data ?? []) as Project[], landmarks, mode: 'live' };
}

export interface LeadInput {
  project_id: string | null;
  name: string;
  email: string;
  whatsapp: string;
  message: string;
  consent: boolean;
}

export async function submitLead(lead: LeadInput): Promise<void> {
  if (!lead.consent) throw new Error('Consent is required.');
  if (!supabase) throw new Error('Demo mode: the backend is not connected, so the enquiry was not sent.');
  const { error } = await supabase.from('leads').insert(lead);
  if (error) throw error;
}
