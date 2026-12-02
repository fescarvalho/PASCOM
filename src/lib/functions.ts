import type { SysFunction } from '@/types';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const DEFAULT_FUNCTIONS: (SysFunction & { type: string })[] = [
    { id: 'live', label: 'Transmissão Ao Vivo', type: 'live', limit_padrao: 2, limit_solenidade: 2, is_active: true },
    { id: 'fotos', label: 'Fotografia', type: 'fotos', limit_padrao: 1, limit_solenidade: 2, is_active: true },
    { id: 'videos', label: 'Captação de Vídeo', type: 'videos', limit_padrao: 1, limit_solenidade: 2, is_active: true },
    { id: 'stories', label: 'Cobertura Stories', type: 'stories', limit_padrao: 0, limit_solenidade: 1, is_active: true },
];

const CANONICAL_ORDER = ['live', 'fotos', 'videos', 'stories'];

export function normalizeSysFunctions(rows?: SysFunction[] | null, onlyActive = false): SysFunction[] {
    const base: SysFunction[] = rows && rows.length > 0 ? rows : DEFAULT_FUNCTIONS;

    const normalized = base.map((fn) => {
        if (fn.id === 'live') {
            return { ...fn, limit_padrao: 2, limit_solenidade: Math.max(fn.limit_solenidade ?? 2, 2) };
        }
        if (fn.id === 'stories') {
            return { ...fn, limit_padrao: 0, limit_solenidade: fn.limit_solenidade > 0 ? fn.limit_solenidade : 1 };
        }
        return fn;
    });

    const filtered = onlyActive ? normalized.filter((fn) => fn.is_active) : normalized;

    return [...filtered].sort((a, b) => {
        const idxA = CANONICAL_ORDER.indexOf(a.id);
        const idxB = CANONICAL_ORDER.indexOf(b.id);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return a.id.localeCompare(b.id);
    });
}

export async function getResolvedFunctions(options?: { onlyActive?: boolean }): Promise<SysFunction[]> {
    const onlyActive = options?.onlyActive ?? false;
    const supabase = await createClient();

    let query = supabase.from('functions').select('*');
    if (onlyActive) {
        query = query.eq('is_active', true);
    }

    const { data: functions } = await query;

    // Auto-sync database rows if service role key is configured and limits are outdated or table is empty
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        const liveRow = functions?.find((f) => f.id === 'live');
        const storiesRow = functions?.find((f) => f.id === 'stories');
        const needsSeed = !functions || functions.length === 0;
        const needsUpdate =
            needsSeed ||
            (liveRow && liveRow.limit_padrao !== 2) ||
            (storiesRow && (storiesRow.limit_padrao !== 0 || storiesRow.limit_solenidade < 1));

        if (needsUpdate) {
            try {
                const adminSupabase = createAdminClient();
                if (needsSeed) {
                    await adminSupabase.from('functions').upsert(DEFAULT_FUNCTIONS, { onConflict: 'id' });
                } else {
                    const updates = [];
                    if (liveRow && liveRow.limit_padrao !== 2) {
                        updates.push({
                            ...liveRow,
                            limit_padrao: 2,
                            limit_solenidade: Math.max(liveRow.limit_solenidade ?? 2, 2),
                        });
                    }
                    if (storiesRow && (storiesRow.limit_padrao !== 0 || storiesRow.limit_solenidade < 1)) {
                        updates.push({
                            ...storiesRow,
                            limit_padrao: 0,
                            limit_solenidade: storiesRow.limit_solenidade > 0 ? storiesRow.limit_solenidade : 1,
                        });
                    }
                    if (updates.length > 0) {
                        await adminSupabase.from('functions').upsert(updates, { onConflict: 'id' });
                    }
                }
            } catch (err) {
                console.error('Failed to auto-sync functions limits:', err);
            }
        }
    }

    return normalizeSysFunctions(functions, onlyActive);
}
