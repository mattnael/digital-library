import { pool } from '../db.js';

// Batas entri katalog agar system instruction tidak membengkak; diprioritaskan
// ke konten paling sering dilihat supaya koleksi besar tetap terwakili.
const CATALOG_LIMIT = 120;
const DESCRIPTION_PREVIEW = 160;

// Konteks dibangun ulang per permintaan (tanpa cache) agar konten yang baru
// diunggah admin langsung dikenali oleh asisten.
export async function getCatalogContext() {
  const { rows } = await pool.query(
    `SELECT c.title, c.content_type, c.author, c.publish_year, c.description,
            co.nama AS course_nama, g.nama AS genre_nama
     FROM contents c
     LEFT JOIN courses co ON co.id = c.course_id
     LEFT JOIN genres g ON g.id = c.genre_id
     WHERE c.is_active
     ORDER BY c.view_count DESC, c.created_at DESC
     LIMIT $1`,
    [CATALOG_LIMIT],
  );

  if (rows.length === 0) {
    return 'Daftar koleksi aktif: (kosong, belum ada konten yang diunggah).';
  }

  const lines = rows.map((row) => {
    const desc = (row.description ?? '').replace(/\s+/g, ' ').trim();
    const preview = desc.length > DESCRIPTION_PREVIEW
      ? `${desc.slice(0, DESCRIPTION_PREVIEW)}…`
      : desc;
    return [
      row.title,
      row.content_type,
      row.author,
      row.publish_year ?? '-',
      row.course_nama ?? '-',
      row.genre_nama ?? '-',
      preview || '-',
    ].join(' | ');
  });

  return [
    'Daftar koleksi aktif perpustakaan (judul | jenis | penulis | tahun | mata kuliah | genre | deskripsi):',
    ...lines,
  ].join('\n');
}
