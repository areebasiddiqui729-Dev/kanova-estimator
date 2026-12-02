import { friendlyError } from './errors';
import { supabase } from './supabase';

export interface SavedCustomer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
}

export type CustomerFields = Omit<SavedCustomer, 'id'>;

const COLUMNS = 'id, name, phone, email, address, notes';

export async function listCustomers(): Promise<SavedCustomer[]> {
  const { data, error } = await supabase.from('customers').select(COLUMNS).order('name');
  if (error) throw friendlyError(error, 'load your customers');
  return data as SavedCustomer[];
}

export async function getCustomer(id: string): Promise<SavedCustomer> {
  const { data, error } = await supabase.from('customers').select(COLUMNS).eq('id', id).single();
  if (error) throw friendlyError(error, 'load this customer');
  return data as SavedCustomer;
}

export async function createCustomer(businessId: string, fields: CustomerFields): Promise<SavedCustomer> {
  const { data, error } = await supabase
    .from('customers')
    .insert({ business_id: businessId, ...fields })
    .select(COLUMNS)
    .single();
  if (error) throw friendlyError(error, 'save the customer');
  return data as SavedCustomer;
}

export async function updateCustomer(id: string, fields: CustomerFields): Promise<void> {
  const { error } = await supabase.from('customers').update(fields).eq('id', id);
  if (error) throw friendlyError(error, 'save the customer');
}

export async function deleteCustomer(id: string): Promise<void> {
  const { error } = await supabase.from('customers').delete().eq('id', id);
  if (error) throw friendlyError(error, 'delete the customer');
}
