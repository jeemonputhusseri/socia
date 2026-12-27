import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Post } from '../../src/db';
import type { PostJob } from '../../src/postJob';
import { Ig } from './instagram';
import { loadToken } from './pull';
import type { DraftStatus, Insta, Store } from './posting';

type Db = SupabaseClient<any, 'socia'>;

/** Instagram itself. */
export async function realInsta(db: Db): Promise<Insta> {
  const ig = await Ig.connect((await loadToken(db)).token);
  const me = await ig.get('me', { fields: ig.canRefresh ? 'user_id' : 'id' });
  const account = String(me.user_id ?? me.id);
  const label = (ai?: boolean): Record<string, string> => (ai ? { is_ai_generated: 'true' } : {});
  return {
    photo: async (url, o) =>
      (await ig.post(`${account}/media`, { image_url: url, ...(o.slide ? { is_carousel_item: 'true' } : { caption: o.caption ?? '', ...label(o.ai) }) })).id,
    carousel: async (slides, caption, ai) => (await ig.post(`${account}/media`, { media_type: 'CAROUSEL', children: slides.join(','), caption, ...label(ai) })).id,
    status: async (draft) => (await ig.get(draft, { fields: 'status_code' })).status_code as DraftStatus,
    publish: async (draft) => (await ig.post(`${account}/media_publish`, { creation_id: draft }, 18_000)).id,
    permalink: async (id) => (await ig.get(id, { fields: 'permalink' })).permalink,
    recent: () => ig.media(12),
    quota: async () => {
      const row = (await ig.get(`${account}/content_publishing_limit`, { fields: 'quota_usage,config' })).data?.[0];
      return { used: row?.quota_usage ?? 0, total: row?.config?.quota_total ?? 50 };
    },
  };
}

const BUCKET = 'socia-posting';
const ROW = 'post:';

/** Jobs live in socia.secrets (only the server reads it), the pictures in a private folder until they are posted. */
export function realStore(db: Db): Store {
  const files = () => db.storage.from(BUCKET);
  const read = (r: { value: string }) => JSON.parse(r.value) as PostJob;
  return {
    async get(id) {
      const { data, error } = await db.from('secrets').select('value,updated_at').eq('name', ROW + id).maybeSingle();
      if (error) throw new Error(`Database: ${error.message}`);
      return data ? { job: read(data), version: data.updated_at as string } : null;
    },
    async put(job, version) {
      const row = { value: JSON.stringify(job), expires_at: null };
      if (!version) {
        const { data, error } = await db.from('secrets').insert({ name: ROW + job.id, ...row, updated_at: new Date().toISOString() }).select('updated_at');
        if (error?.code === '23505') return null; // another device was first
        if (error) throw new Error(`Database: ${error.message}`);
        return data![0].updated_at;
      }
      const at = new Date(Math.max(Date.now(), Date.parse(version) + 1)).toISOString();
      const { data, error } = await db.from('secrets').update({ ...row, updated_at: at }).eq('name', ROW + job.id).eq('updated_at', version).select('updated_at');
      if (error) throw new Error(`Database: ${error.message}`);
      return data?.[0]?.updated_at ?? null;
    },
    async all() {
      const { data, error } = await db.from('secrets').select('value').like('name', `${ROW}%`).order('updated_at', { ascending: false }).limit(100);
      if (error) throw new Error(`Database: ${error.message}`);
      return (data ?? []).map(read);
    },
    async addPhoto(bytes) {
      const name = `${randomUUID()}.jpg`;
      const put = () => files().upload(name, bytes, { contentType: 'image/jpeg' });
      let { error } = await put();
      if (error && /bucket/i.test(error.message)) {
        // The first picture ever: the folder is made here, closed to everyone but the server.
        await db.storage.createBucket(BUCKET, { public: false, fileSizeLimit: 8_000_000, allowedMimeTypes: ['image/jpeg'] });
        ({ error } = await put());
      }
      if (error) throw new Error(`Storage: ${error.message}`);
      return name;
    },
    async photoUrl(name) {
      const { data, error } = await files().createSignedUrl(name, 3600);
      if (error) throw new Error(`Storage: ${error.message}`);
      return data.signedUrl;
    },
    async dropPhotos(names) {
      if (names.length) await files().remove(names);
    },
    async tidy(keep) {
      const { data } = await files().list('', { limit: 200, sortBy: { column: 'created_at', order: 'asc' } });
      const old = (data ?? []).filter((f) => !keep.has(f.name) && f.created_at && Date.now() - Date.parse(f.created_at) > 86_400_000);
      if (old.length) await files().remove(old.map((f) => f.name));
    },
    async planned(id) {
      const { data, error } = await db.from('posts').select('data,deleted_at').eq('id', id).maybeSingle();
      if (error) throw new Error(`Database: ${error.message}`);
      return data ? { ...(data.data as Post), deleted_at: data.deleted_at } : null;
    },
  };
}
