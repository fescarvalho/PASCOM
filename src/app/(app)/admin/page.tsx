import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getResolvedFunctions } from '@/lib/functions';
import { redirect } from 'next/navigation';
import { AdminClient } from './AdminClient';

export default async function AdminPage() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user!.id)
        .single();

    if (profile?.role !== 'admin') {
        redirect('/dashboard');
    }

    const adminSupabase = createAdminClient();

    const { data: allMembers } = await adminSupabase
        .from('profiles')
        .select('*')
        .order('full_name', { ascending: true });

    const sysFunctions = await getResolvedFunctions({ onlyActive: false });

    return <AdminClient profiles={allMembers || []} sysFunctions={sysFunctions} />;
}
