//! Kerangka jendela yang digambar langsung oleh Windows sebelum mesin web menyala, supaya pembukaan tidak kosong.
//! Letaknya meniru ui/style.css; begitu UI siap, kerangka ini tertutup dengan sendirinya.
use windows::Win32::{Foundation::{COLORREF, HWND, RECT}, Graphics::Gdi::*, UI::WindowsAndMessaging::GetClientRect};

pub enum Kind {
    Browser { side: i32, bookmarks: bool },
    Welcome,
}

type Block = (i32, i32, i32, i32, i32, usize);

/// Kotak (x, y, lebar, tinggi, sudut, warna) dalam piksel CSS. Warna: 0 latar, 1 permukaan, 2 bentuk samar.
fn blocks(kind: &Kind, w: i32, h: i32) -> Vec<Block> {
    match kind {
        Kind::Welcome => vec![(0, 0, w, h, 0, 1), (0, 0, w, h * 44 / 100, 0, 2), (32, h * 44 / 100 + 48, w * 55 / 100, 26, 10, 2), (32, h * 44 / 100 + 92, w * 72 / 100, 14, 7, 2), (32, h * 44 / 100 + 116, w * 48 / 100, 14, 7, 2), (w - 172, h - 62, 140, 38, 12, 2)],
        Kind::Browser { side, bookmarks } => {
            // Tab di samping: toolbar menumpang di bar judul, dan kotak alamatnya di tengah.
            let beside = *side > 0;
            let (left, bar) = (*side, if beside { 0 } else { 42 });
            let top = if beside { 48 } else { bar + 52 };
            let body = top + if *bookmarks { 34 } else { 0 };
            let mut list = vec![(0, 0, w, h, 0, 0), if beside { (left, top + if *bookmarks { 34 } else { 0 }, w - left, h, 8, 1) } else { (left, bar, w - left, h - bar, 0, 1) }];
            if *side == 0 {
                list.push((60, 4, 190, bar + 8, 12, 1));
                list.push((70, 15, 16, 16, 6, 2));
                list.push((96, 17, 92, 12, 6, 2));
            }
            if beside {
                let wide = (w - 560).clamp(60, 720);
                list.extend([0, 1, 2, 3].map(|n| (18 + n * 38, 15, 18, 18, 9, 2)));
                list.push((170 + (w - 510 - wide).max(0) / 2, 6, wide, 36, 14, 2));
            } else {
                list.extend([0, 1, 2].map(|n| (left + 18 + n * 38, bar + 17, 18, 18, 9, 2)));
                list.push((left + 140, bar + 8, (w - left - 330).max(60), 36, 18, 2));
                list.extend([0, 1, 2].map(|n| (w - 150 + n * 46, bar + 15, 22, 22, 9, 2)));
            }
            // Beranda: jam, kotak pencarian, dan pintasan di tengah.
            let (middle, start) = (left + (w - left) / 2, body + (h - body) * 24 / 100);
            let wide = (w - left - 88).min(760);
            list.push((middle - 110, start, 220, 64, 18, 2));
            list.push((middle - 90, start + 80, 180, 14, 7, 2));
            list.push((middle - wide / 2, start + 124, wide, 60, 30, 2));
            list.extend((0..6).map(|n| (middle - 282 + n * 96 + 16, start + 222, 52, 52, 14, 2)).filter(|icon| icon.0 >= left && icon.0 + icon.2 <= w));
            list
        }
    }
}

pub fn draw(window: HWND, scale: f64, dark: bool, kind: &Kind) {
    let colors = if dark { [0x0f0f0f, 0x1c1c1c, 0x2a2a2a] } else { [0xeaecec, 0xffffff, 0xecefef] }; // BBGGRR
    let px = |value: i32| (value as f64 * scale).round() as i32;
    unsafe {
        let mut area = RECT::default();
        if GetClientRect(window, &mut area).is_err() {
            return;
        }
        // Latar jendelanya diselesaikan dulu; kalau menyusul, kerangkanya terhapus.
        let _ = UpdateWindow(window);
        let screen = GetDC(Some(window));
        SelectObject(screen, GetStockObject(NULL_PEN));
        let wide = (area.right as f64 / scale) as i32;
        for (x, y, w, h, corner, color) in blocks(kind, wide, (area.bottom as f64 / scale) as i32) {
            let x = if crate::bahasa::code() == "ar" { wide - x - w } else { x };
            let brush = CreateSolidBrush(COLORREF(colors[color]));
            let old = SelectObject(screen, brush.into());
            let _ = RoundRect(screen, px(x), px(y), px(x + w) + 1, px(y + h) + 1, px(corner * 2), px(corner * 2));
            SelectObject(screen, old);
            let _ = DeleteObject(brush.into());
        }
        ReleaseDC(Some(window), screen);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semua_kotak_di_dalam_jendela() {
        for kind in [Kind::Welcome, Kind::Browser { side: 0, bookmarks: true }, Kind::Browser { side: 340, bookmarks: false }] {
            for (w, h) in [(640, 420), (1280, 800), (2560, 1400)] {
                assert!(blocks(&kind, w, h).iter().all(|(x, _, width, height, ..)| *x >= 0 && x + width <= w && *width > 0 && *height > 0));
            }
        }
    }
}
