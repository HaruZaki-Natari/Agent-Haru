//! Haru.io — รวมเกมแนว .io 3 เกมในแอพเดียว เล่นออฟไลน์ เขียนด้วย Rust ทั้งหมด
//!
//! เกมที่มี:
//!  - Slither   (งูยาวทะลวงโลก)  : ควบคุมงู เก็บลูกแก้วเร่งโต หลบงูตัวอื่น
//!  - Agar      (เซลล์ยักษ์)      : กินจุดเล็กให้ตัวใหญ่ กลืนเซลล์เล็กกว่า หลบไวรัส
//!  - Diep      (รถถัง)           : ยิงรูปทรงเก็บ XP อัปเกรด ดวลรถถัง AI
//!
//! โค้ดนี้ถูก compile เป็น WebAssembly แล้วฝังใน APK (ดู android-shell/) ให้เล่นออฟไลน์
//! ตัวละครหลักวาดจากสไปรต์พิกเซลหลายเฟรม (กะพริบตา/ก้าวขา/ปากอ้า) ที่นิยามในไฟล์นี้

use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::{CanvasRenderingContext2d, HtmlCanvasElement, HtmlElement, KeyboardEvent, PointerEvent};

const W: f64 = 960.0;
const H: f64 = 540.0;
const CX: f64 = W / 2.0;
const CY: f64 = H / 2.0;
const TAU: f64 = std::f64::consts::TAU;
const PI: f64 = std::f64::consts::PI;

// ------------------------------------------------------------------ helpers

fn window() -> web_sys::Window {
    web_sys::window().expect("window")
}
fn document() -> web_sys::Document {
    window().document().expect("document")
}
fn el(id: &str) -> HtmlElement {
    document()
        .get_element_by_id(id)
        .expect("missing element id")
        .dyn_into()
        .expect("element is not an HtmlElement")
}
fn set_text(e: &HtmlElement, s: &str) {
    e.set_text_content(Some(s));
}
fn show(e: &HtmlElement, v: &str) {
    let _ = e.style().set_property("display", v);
}
fn hide(e: &HtmlElement) {
    let _ = e.style().set_property("display", "none");
}
fn storage_get(k: &str) -> Option<String> {
    let storage = window().local_storage().ok()?;
    let storage = storage?;
    storage.get_item(k).ok().flatten()
}
fn storage_set(k: &str, v: &str) {
    if let Ok(Some(s)) = window().local_storage() {
        let _ = s.set_item(k, v);
    }
}
fn best_of(key: &str) -> i64 {
    storage_get(key).and_then(|s| s.parse::<i64>().ok()).unwrap_or(0)
}

struct Rng(u64);
impl Rng {
    fn new(seed: u64) -> Self {
        Rng(seed | 1)
    }
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        ((self.0 >> 11) as f64) / ((1u64 << 53) as f64)
    }
    fn range(&mut self, a: f64, b: f64) -> f64 {
        a + (b - a) * self.next()
    }
    fn pick<'a>(&mut self, arr: &'a [&'a str]) -> &'a str {
        let i = (self.next() * arr.len() as f64) as usize;
        arr[i % arr.len()]
    }
}

#[derive(Clone, Copy, Debug, Default)]
struct V {
    x: f64,
    y: f64,
}
impl V {
    fn new(x: f64, y: f64) -> Self {
        V { x, y }
    }
    fn zero() -> Self {
        V { x: 0.0, y: 0.0 }
    }
    fn len(self) -> f64 {
        (self.x * self.x + self.y * self.y).sqrt()
    }
    fn dist2(self, o: V) -> f64 {
        let dx = self.x - o.x;
        let dy = self.y - o.y;
        dx * dx + dy * dy
    }
    fn norm(self) -> V {
        let l = self.len();
        if l < 1e-6 {
            V { x: 1.0, y: 0.0 }
        } else {
            V { x: self.x / l, y: self.y / l }
        }
    }
}
impl std::ops::Add for V {
    type Output = V;
    fn add(self, o: V) -> V {
        V::new(self.x + o.x, self.y + o.y)
    }
}
impl std::ops::Sub for V {
    type Output = V;
    fn sub(self, o: V) -> V {
        V::new(self.x - o.x, self.y - o.y)
    }
}
impl std::ops::Mul<f64> for V {
    type Output = V;
    fn mul(self, s: f64) -> V {
        V::new(self.x * s, self.y * s)
    }
}

fn angle_turn(cur: f64, target: f64, max_delta: f64) -> f64 {
    let mut d = (target - cur).rem_euclid(TAU) - PI;
    if d > PI {
        d -= TAU;
    }
    cur + d.clamp(-max_delta, max_delta)
}

fn circ(ctx: &CanvasRenderingContext2d, x: f64, y: f64, r: f64, color: &str, alpha: f64) {
    if r <= 0.0 {
        return;
    }
    ctx.set_global_alpha(alpha);
    ctx.set_fill_style(&JsValue::from_str(color));
    ctx.begin_path();
    ctx.arc(x, y, r, 0.0, TAU);
    ctx.fill();
    ctx.set_global_alpha(1.0);
}

fn ring(ctx: &CanvasRenderingContext2d, x: f64, y: f64, r: f64, color: &str, width: f64, alpha: f64) {
    ctx.set_global_alpha(alpha);
    ctx.set_stroke_style(&JsValue::from_str(color));
    ctx.set_line_width(width);
    ctx.begin_path();
    ctx.arc(x, y, r, 0.0, TAU);
    ctx.stroke();
    ctx.set_global_alpha(1.0);
}

fn txt(ctx: &CanvasRenderingContext2d, msg: &str, x: f64, y: f64, size: f64, color: &str, alpha: f64, bold: bool) {
    ctx.set_global_alpha(alpha);
    ctx.set_font(&format!(
        "{} {}px system-ui, sans-serif",
        if bold { "700" } else { "400" },
        size as i32
    ));
    let w = ctx.measure_text(msg).map(|m| m.width()).unwrap_or(msg.len() as f64 * size * 0.6);
    ctx.set_fill_style(&JsValue::from_str(color));
    ctx.fill_text(msg, x - w / 2.0, y + size * 0.35);
    ctx.set_global_alpha(1.0);
}

fn draw_grid(ctx: &CanvasRenderingContext2d, left: f64, top: f64, right: f64, bottom: f64, step: f64, color: &str, alpha: f64) {
    ctx.set_global_alpha(alpha);
    ctx.set_stroke_style(&JsValue::from_str(color));
    ctx.set_line_width(1.0);
    ctx.begin_path();
    let mut x = (left / step).floor() * step;
    while x <= right {
        ctx.move_to(x, top);
        ctx.line_to(x, bottom);
        x += step;
    }
    let mut y = (top / step).floor() * step;
    while y <= bottom {
        ctx.move_to(left, y);
        ctx.line_to(right, y);
        y += step;
    }
    ctx.stroke();
    ctx.set_global_alpha(1.0);
}

#[derive(Clone)]
struct Particle {
    pos: V,
    vel: V,
    life: f64,
    max_life: f64,
    r: f64,
    color: &'static str,
}

fn burst(particles: &mut Vec<Particle>, pos: V, n: usize, color: &'static str, rng: &mut Rng) {
    for _ in 0..n {
        let a = rng.next() * TAU;
        let sp = rng.range(0.6, 3.4);
        particles.push(Particle {
            pos,
            vel: V::new(a.cos() * sp, a.sin() * sp - 1.0),
            life: rng.range(16.0, 38.0),
            max_life: 38.0,
            r: rng.range(2.0, 5.0),
            color,
        });
    }
}

fn update_particles(particles: &mut Vec<Particle>, dt: f64) {
    let mut i = particles.len();
    while i > 0 {
        i -= 1;
        let p = &mut particles[i];
        p.pos = p.pos + p.vel * dt;
        p.vel.y += 0.12 * dt;
        p.life -= dt;
        if p.life <= 0.0 {
            particles.remove(i);
        }
    }
}

fn draw_particles(ctx: &CanvasRenderingContext2d, particles: &[Particle]) {
    for p in particles {
        circ(ctx, p.pos.x, p.pos.y, p.r, p.color, (p.life / p.max_life).clamp(0.0, 1.0));
    }
}

// ------------------------------------------------------- สไปรต์ตัวละครหลายเฟรม

fn sprite_color(c: char) -> Option<&'static str> {
    match c {
        'B' => Some("#38bdf8"),
        'D' => Some("#0369a1"),
        'L' => Some("#bae6fd"),
        'W' => Some("#ffffff"),
        'K' => Some("#0f172a"),
        'P' => Some("#fb7185"),
        _ => None,
    }
}

/// สไปรต์สลाइम 16x14 จำนวน 4 เฟรม:
/// เฟรม 0: ยืนปกติ ตาโต · เฟรม 1: ก้าวขา+มองข้าง · เฟรม 2: กะพริบตา · เฟรม 3: ก้าวขา+ปากอ้า
const SLIME_FRAMES: [[&str; 14]; 4] = [
    [
        "................",
        "..BBBBBBBBBBBB..",
        ".BBBBBBBBBBBBBB.",
        ".BBLLBBBBBBBBBB.",
        "BBBBBBBBBBBBBBBB",
        "BBBBWWBBBBWWBBBB",
        "BBBBWKBBBBWKBBBB",
        "BBBBBBBBBBBBBBBB",
        "BBBBBBBKKBBBBBBB",
        "BBPBBBBBBBBBPBB",
        "BBBBBBBBBBBBBBBB",
        ".BBBBBBBBBBBBBB.",
        "..BBBBBBBBBBBB..",
        "..DDDDDDDDDDDD..",
    ],
    [
        "................",
        "..BBBBBBBBBBBB..",
        ".BBBBBBBBBBBBBB.",
        ".BBLLBBBBBBBBBB.",
        "BBBBBBBBBBBBBBBB",
        "BBBBWWBBBBWWBBBB",
        "BBBBKWBBBBKWBBBB",
        "BBBBBBBBBBBBBBBB",
        "BBBBBBBKKBBBBBBB",
        "BBPBBBBBBBBBPBB",
        "BBBBBBBBBBBBBBBB",
        ".BBBBBBBBBBBBBB.",
        "..BBBBBBBBBBBB..",
        ".DDDDD....DDDDD.",
    ],
    [
        "................",
        "..BBBBBBBBBBBB..",
        ".BBBBBBBBBBBBBB.",
        ".BBLLBBBBBBBBBB.",
        "BBBBBBBBBBBBBBBB",
        "BBBBKKBBBBKKBBBB",
        "BBBBBBBBBBBBBBBB",
        "BBBBBBBBBBBBBBBB",
        "BBBBBBBKKBBBBBBB",
        "BBPBBBBBBBBBPBB",
        "BBBBBBBBBBBBBBBB",
        ".BBBBBBBBBBBBBB.",
        "..BBBBBBBBBBBB..",
        "..DDDDDDDDDDDD..",
    ],
    [
        "................",
        "..BBBBBBBBBBBB..",
        ".BBBBBBBBBBBBBB.",
        ".BBLLBBBBBBBBBB.",
        "BBBBBBBBBBBBBBBB",
        "BBBBWWBBBBWWBBBB",
        "BBBBWKBBBBWKBBBB",
        "BBBBBBBBBBBBBBBB",
        "BBBBBBKKKKBBBBBB",
        "BBPBBBBBBBBBPBB",
        "BBBBBBBBBBBBBBBB",
        ".BBBBBBBBBBBBBB.",
        "..BBBBBBBBBBBB..",
        ".DDDDD....DDDDD.",
    ],
];

fn draw_sprite(ctx: &CanvasRenderingContext2d, rows: &[&str], x: f64, y: f64, px: f64) {
    for (r, row) in rows.iter().enumerate() {
        for (c, ch) in row.chars().enumerate() {
            if let Some(color) = sprite_color(ch) {
                ctx.set_fill_style(&JsValue::from_str(color));
                ctx.fill_rect(x + c as f64 * px, y + r as f64 * px, px, px);
            }
        }
    }
}

// ------------------------------------------------------------------ input

#[derive(Clone, Copy)]
struct PointerInfo {
    pos: V,
    start: V,
}

#[derive(Default)]
struct Input {
    pointers: HashMap<i32, PointerInfo>,
    aim: V,
    seen_pointer: bool,
    mouse_down: bool,
    fire_btn: bool,
    boost_btn: bool,
    keys: HashSet<String>,
}

impl Input {
    fn new() -> Self {
        Input {
            aim: V::new(CX + 140.0, CY),
            ..Default::default()
        }
    }
    fn key_vec(&self) -> V {
        let mut x = 0.0;
        let mut y = 0.0;
        if self.keys.contains("ArrowRight") || self.keys.contains("KeyD") {
            x += 1.0;
        }
        if self.keys.contains("ArrowLeft") || self.keys.contains("KeyA") {
            x -= 1.0;
        }
        if self.keys.contains("ArrowDown") || self.keys.contains("KeyS") {
            y += 1.0;
        }
        if self.keys.contains("ArrowUp") || self.keys.contains("KeyW") {
            y -= 1.0;
        }
        V::new(x, y)
    }
    fn move_vec(&self) -> V {
        let kv = self.key_vec();
        if kv.len() > 0.01 {
            return kv.norm();
        }
        if let Some(p) = self.pointers.values().next() {
            let d = p.pos - p.start;
            let l = d.len();
            if l > 6.0 {
                return d.norm() * (l / 70.0).min(1.0);
            }
        }
        V::zero()
    }
    fn boost(&self) -> bool {
        self.boost_btn || self.keys.contains("ShiftLeft") || self.keys.contains("ShiftRight")
    }
    fn fire(&self) -> bool {
        self.fire_btn || self.mouse_down || self.keys.contains("Space")
    }
    fn aim_angle(&self) -> f64 {
        let d = self.aim - V::new(CX, CY);
        if d.len() < 4.0 {
            0.0
        } else {
            d.y.atan2(d.x)
        }
    }
}

// ------------------------------------------------------------------ Slither

const SL_CENTER: V = V { x: 1200.0, y: 1200.0 };
const SL_R: f64 = 1150.0;
const ORB_COLORS: [&str; 6] = ["#22d3ee", "#f472b6", "#fbbf24", "#34d399", "#a78bfa", "#fb7185"];

#[derive(Clone, Copy)]
struct Orb {
    pos: V,
    r: f64,
    color: &'static str,
    phase: f64,
}

fn random_in_disc(rng: &mut Rng, center: V, radius: f64) -> V {
    let a = rng.next() * TAU;
    let d = (rng.next().sqrt()) * radius;
    V::new(center.x + a.cos() * d, center.y + a.sin() * d)
}

struct SnakeAI {
    name: &'static str,
    color: &'static str,
    trail: Vec<V>,
    angle: f64,
    len: f64,
    speed: f64,
    wander: f64,
    turn: f64,
}

#[derive(Default)]
struct Slither {
    trail: Vec<V>,
    angle: f64,
    len: f64,
    orbs: Vec<Orb>,
    snakes: Vec<SnakeAI>,
    eaten: i64,
    boosting: bool,
    boost_drop: f64,
    over: bool,
}

fn make_trail(head: V, angle: f64, points: usize) -> Vec<V> {
    let mut t = Vec::with_capacity(points);
    for i in 0..points {
        t.push(V::new(head.x - angle.cos() * i as f64 * 6.0, head.y - angle.sin() * i as f64 * 6.0));
    }
    t
}

fn reset_snake(s: &mut SnakeAI, rng: &mut Rng) {
    let pos = random_in_disc(rng, SL_CENTER, 950.0);
    s.angle = rng.next() * TAU;
    s.len = rng.range(34.0, 85.0);
    s.speed = rng.range(2.7, 3.3);
    s.wander = 60.0;
    s.turn = 0.0;
    s.trail = make_trail(pos, s.angle, s.len as usize);
}

fn move_snake(trail: &mut Vec<V>, angle: f64, dist: f64, desired: f64) {
    if trail.is_empty() {
        return;
    }
    let head = trail[0] + V::new(angle.cos() * dist, angle.sin() * dist);
    trail.insert(0, head);
    let want = desired as usize;
    while trail.len() > want {
        trail.pop();
    }
}

fn spawn_orb(rng: &mut Rng) -> Orb {
    Orb {
        pos: random_in_disc(rng, SL_CENTER, SL_R - 40.0),
        r: rng.range(4.0, 9.0),
        color: ORB_COLORS[(rng.next() * ORB_COLORS.len() as f64) as usize % ORB_COLORS.len()],
        phase: rng.next() * TAU,
    }
}

impl Slither {
    fn reset(&mut self, rng: &mut Rng) {
        self.trail = make_trail(SL_CENTER, 0.0, 42);
        self.angle = 0.0;
        self.len = 42.0;
        self.orbs = Vec::with_capacity(240);
        for _ in 0..240 {
            self.orbs.push(spawn_orb(rng));
        }
        let names = ["น้องมุก", "พี่หมี", "เจ้าแมว", "สายฟ้า", "น้องฝน", "พี่ช้าง"];
        let colors = ["#f472b6", "#fbbf24", "#a78bfa", "#fb7185", "#34d399", "#60a5fa"];
        self.snakes = Vec::with_capacity(names.len());
        for (i, n) in names.iter().enumerate() {
            let mut s = SnakeAI {
                name: n,
                color: colors[i % colors.len()],
                trail: Vec::new(),
                angle: 0.0,
                len: 40.0,
                speed: 3.0,
                wander: 0.0,
                turn: 0.0,
            };
            reset_snake(&mut s, rng);
            self.snakes.push(s);
        }
        self.eaten = 0;
        self.boosting = false;
        self.boost_drop = 0.0;
        self.over = false;
    }
    fn score(&self) -> f64 {
        self.eaten as f64 * 10.0 + self.len * 1.5
    }
    fn cam(&self) -> V {
        if self.trail.is_empty() {
            SL_CENTER
        } else {
            self.trail[0]
        }
    }
    fn zoom(&self) -> f64 {
        (1.12 - self.len * 0.0016).clamp(0.52, 1.08)
    }
}

fn update_slither(st: &mut Slither, input: &Input, rng: &mut Rng, particles: &mut Vec<Particle>, dt: f64) {
    if st.over || st.trail.is_empty() {
        return;
    }
    // ผู้เล่น
    let kv = input.key_vec();
    let mut target = st.angle;
    if kv.len() > 0.01 {
        target = kv.y.atan2(kv.x);
    } else if input.seen_pointer {
        target = input.aim_angle();
    }
    st.angle = angle_turn(st.angle, target, 0.30 * dt);
    st.boosting = input.boost() && st.len > 26.0;
    let speed = if st.boosting { 5.9 } else { 3.1 };
    move_snake(&mut st.trail, st.angle, speed * dt, st.len);
    if st.boosting {
        st.boost_drop += dt;
        if st.boost_drop > 20.0 {
            st.boost_drop = 0.0;
            st.len = (st.len - 1.6).max(20.0);
            let tail = st.trail[st.trail.len() - 1];
            st.orbs.push(Orb { pos: tail, r: 6.0, color: "#22d3ee", phase: 0.0 });
        }
    }
    let head = st.trail[0];
    if head.dist2(SL_CENTER) > SL_R * SL_R {
        st.over = true;
        burst(particles, head, 26, "#fb7185", rng);
        return;
    }
    // ผู้เล่นกินลูกแก้ว
    let mut gained = 0.0f64;
    let mut i = st.orbs.len();
    while i > 0 {
        i -= 1;
        let o = st.orbs[i];
        if head.dist2(o.pos) < (o.r + 13.0) * (o.r + 13.0) {
            st.orbs.swap_remove(i);
            st.orbs.push(spawn_orb(rng));
            gained += o.r * 0.55;
            st.eaten += 1;
            burst(particles, o.pos, 8, o.color, rng);
        }
    }
    st.len += gained;

    // งู AI
    for si in 0..st.snakes.len() {
        let shead = st.snakes[si].trail[0];
        // หาลูกแก้วใกล้สุด
        let mut best_d = 560.0 * 560.0;
        let mut best_pos: Option<V> = None;
        for o in st.orbs.iter() {
            let d = shead.dist2(o.pos);
            if d < best_d {
                best_d = d;
                best_pos = Some(o.pos);
            }
        }
        let mut desired = st.snakes[si].angle;
        if shead.dist2(SL_CENTER) > 1020.0 * 1020.0 {
            let to_c = SL_CENTER - shead;
            desired = to_c.y.atan2(to_c.x);
        } else if let Some(p) = best_pos {
            let d = p - shead;
            desired = d.y.atan2(d.x);
        } else {
            st.snakes[si].wander -= dt;
            if st.snakes[si].wander <= 0.0 {
                st.snakes[si].wander = rng.range(50.0, 120.0);
                st.snakes[si].turn = rng.range(-1.1, 1.1);
            }
            desired = st.snakes[si].angle + st.snakes[si].turn * 0.03;
        }
        let cur = st.snakes[si].angle;
        st.snakes[si].angle = angle_turn(cur, desired, 0.17 * dt);
        let ang = st.snakes[si].angle;
        let sp = st.snakes[si].speed;
        let ln = st.snakes[si].len;
        move_snake(&mut st.snakes[si].trail, ang, sp * dt, ln);
        // AI กินลูกแก้ว
        let h2 = st.snakes[si].trail[0];
        let mut add = 0.0f64;
        let mut j = st.orbs.len();
        while j > 0 {
            j -= 1;
            let o = st.orbs[j];
            if h2.dist2(o.pos) < (o.r + 13.0) * (o.r + 13.0) {
                st.orbs.swap_remove(j);
                st.orbs.push(spawn_orb(rng));
                add += o.r * 0.5;
            }
        }
        st.snakes[si].len += add;
    }

    // ชนกัน: ผู้เล่นชนตัว AI / AI ชนตัวผู้เล่น
    let phead = st.trail[0];
    for si in 0..st.snakes.len() {
        let ahead = st.snakes[si].trail[0];
        let mut ai_died = false;
        let mut j = 3usize;
        while j < st.snakes[si].trail.len() {
            if ahead.dist2(st.trail[j]) < 14.0 * 14.0 {
                ai_died = true;
                break;
            }
            j += 3;
        }
        if ai_died {
            let old_trail = st.snakes[si].trail.clone();
            let mut k = 0usize;
            while k < old_trail.len() {
                let p = old_trail[k];
                st.orbs.push(Orb { pos: p, r: rng.range(5.0, 9.0), color: st.snakes[si].color, phase: rng.next() * TAU });
                k += 8;
            }
            burst(particles, ahead, 20, st.snakes[si].color, rng);
            reset_snake(&mut st.snakes[si], rng);
            continue;
        }
        let mut pi = 1usize;
        while pi < st.snakes[si].trail.len() {
            if phead.dist2(st.snakes[si].trail[pi]) < 13.0 * 13.0 {
                st.over = true;
                burst(particles, phead, 26, "#fb7185", rng);
                return;
            }
            pi += 3;
        }
    }
}

fn draw_snake_body(ctx: &CanvasRenderingContext2d, trail: &[V], color: &str) {
    let mut i = trail.len();
    while i > 0 {
        i -= 1;
        let p = trail[i];
        let t = if trail.is_empty() { 0.0 } else { i as f64 / trail.len() as f64 };
        let r = (15.0 * (1.0 - t * 0.62)).max(3.0);
        circ(ctx, p.x, p.y, r, color, 0.96);
        if i % 6 == 0 {
            circ(ctx, p.x, p.y, r * 0.45, "#ffffff", 0.20);
        }
    }
}

fn draw_slither(ctx: &CanvasRenderingContext2d, st: &Slither, cam: V, zoom: f64, time_ms: f64) {
    let left = cam.x - (W / 2.0) / zoom;
    let right = cam.x + (W / 2.0) / zoom;
    let top = cam.y - (H / 2.0) / zoom;
    let bottom = cam.y + (H / 2.0) / zoom;
    circ(ctx, SL_CENTER.x, SL_CENTER.y, SL_R, "#064e3b", 0.55);
    draw_grid(ctx, left, top, right, bottom, 140.0, "#34d399", 0.10);
    ring(ctx, SL_CENTER.x, SL_CENTER.y, SL_R, "#34d399", 10.0, 0.9);
    ring(ctx, SL_CENTER.x, SL_CENTER.y, SL_R - 24.0, "#f43f5e", 3.0, 0.35);

    for o in st.orbs.iter() {
        if o.pos.x < left - 30.0 || o.pos.x > right + 30.0 || o.pos.y < top - 30.0 || o.pos.y > bottom + 30.0 {
            continue;
        }
        let r = o.r * (1.0 + 0.16 * ((time_ms * 0.006) + o.phase).sin());
        circ(ctx, o.pos.x, o.pos.y, r, o.color, 0.95);
        circ(ctx, o.pos.x - r * 0.3, o.pos.y - r * 0.3, r * 0.35, "#ffffff", 0.8);
    }

    for s in st.snakes.iter() {
        draw_snake_body(ctx, &s.trail, s.color);
        if let Some(h) = s.trail.first() {
            let px = -s.angle.sin();
            let py = s.angle.cos();
            circ(ctx, h.x + s.angle.cos() * 7.0 + px * 6.0, h.y + s.angle.sin() * 7.0 + py * 6.0, 4.6, "#ffffff", 1.0);
            circ(ctx, h.x + s.angle.cos() * 7.0 - px * 6.0, h.y + s.angle.sin() * 7.0 - py * 6.0, 4.6, "#ffffff", 1.0);
            circ(ctx, h.x + s.angle.cos() * 9.0 + px * 6.0, h.y + s.angle.sin() * 9.0 + py * 6.0, 2.3, "#0f172a", 1.0);
            circ(ctx, h.x + s.angle.cos() * 9.0 - px * 6.0, h.y + s.angle.sin() * 9.0 - py * 6.0, 2.3, "#0f172a", 1.0);
            txt(ctx, s.name, h.x, h.y - 30.0, 16.0, "#ffffff", 0.85, true);
        }
    }

    // ผู้เล่น: ตัว + หัวสไปรต์หมุนตามทิศ
    draw_snake_body(ctx, &st.trail, "#38bdf8");
    if st.boosting {
        if let Some(h) = st.trail.first() {
            for k in 0..3 {
                let bx = h.x - st.angle.cos() * (24.0 + k as f64 * 14.0);
                let by = h.y - st.angle.sin() * (24.0 + k as f64 * 14.0);
                circ(ctx, bx, by, 5.0 - k as f64, "#7dd3fc", 0.5);
            }
        }
    }
    if let Some(h) = st.trail.first() {
        let frame = ((time_ms / 180.0) as usize) % 4;
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.rotate(st.angle);
        draw_sprite(ctx, &SLIME_FRAMES[frame], -17.6, -15.4, 2.2);
        ctx.restore();
    }
}

// ------------------------------------------------------------------ Agar

const AG_WORLD: f64 = 2000.0;
const CELL_COLORS: [&str; 8] = ["#f472b6", "#fbbf24", "#34d399", "#60a5fa", "#fb7185", "#a78bfa", "#facc15", "#2dd4bf"];
const PELLET_COLORS: [&str; 6] = ["#22d3ee", "#f472b6", "#fbbf24", "#34d399", "#e2e8f0", "#a78bfa"];

struct AgarCell {
    pos: V,
    r: f64,
    color: &'static str,
    name: &'static str,
    heading: f64,
}

#[derive(Clone, Copy)]
struct Pellet {
    pos: V,
    r: f64,
    color: &'static str,
}

struct Virus {
    pos: V,
}

#[derive(Default)]
struct Agar {
    player_pos: V,
    player_r: f64,
    cells: Vec<AgarCell>,
    pellets: Vec<Pellet>,
    viruses: Vec<Virus>,
    eaten: i64,
    iframes_until: f64,
    shake: f64,
    over: bool,
}

fn agar_speed(r: f64) -> f64 {
    (150.0 / (r + 34.0)).clamp(1.05, 4.3)
}

fn random_cell(rng: &mut Rng, name: &'static str, color: &'static str, r: f64) -> AgarCell {
    AgarCell {
        pos: V::new(rng.range(80.0, AG_WORLD - 80.0), rng.range(80.0, AG_WORLD - 80.0)),
        r,
        color,
        name,
        heading: rng.next() * TAU,
    }
}

impl Agar {
    fn reset(&mut self, rng: &mut Rng) {
        self.player_pos = V::new(AG_WORLD / 2.0, AG_WORLD / 2.0);
        self.player_r = 18.0;
        let names = ["มุกจัง", "หมีโต", "แมวส้ม", "สายฟ้า", "ฝนหวาน", "ช้างยักษ์", "น้องโป"];
        self.cells = Vec::with_capacity(names.len());
        for (i, n) in names.iter().enumerate() {
            let r0 = rng.range(13.0, 34.0);
            self.cells.push(random_cell(rng, n, CELL_COLORS[i % CELL_COLORS.len()], r0));
        }
        self.pellets = Vec::with_capacity(320);
        for _ in 0..320 {
            self.pellets.push(Pellet {
                pos: V::new(rng.range(20.0, AG_WORLD - 20.0), rng.range(20.0, AG_WORLD - 20.0)),
                r: rng.range(4.0, 8.0),
                color: rng.pick(&PELLET_COLORS),
            });
        }
        self.viruses = Vec::with_capacity(12);
        for _ in 0..12 {
            let vx = rng.range(60.0, AG_WORLD - 60.0);
            let vy = rng.range(60.0, AG_WORLD - 60.0);
            self.viruses.push(Virus { pos: V::new(vx, vy) });
        }
        self.eaten = 0;
        self.iframes_until = 0.0;
        self.shake = 0.0;
        self.over = false;
    }
    fn score(&self) -> f64 {
        self.player_r * self.player_r / 8.0 + self.eaten as f64 * 5.0
    }
    fn cam(&self) -> V {
        self.player_pos
    }
    fn zoom(&self) -> f64 {
        (26.0 / self.player_r).clamp(0.38, 1.25)
    }
}

fn agar_eat_pellets(pos: V, r: f64, pellets: &mut Vec<Pellet>, rng: &mut Rng) -> f64 {
    let mut gained = 0.0;
    let mut i = pellets.len();
    while i > 0 {
        i -= 1;
        let p = pellets[i];
        if pos.dist2(p.pos) < (r + p.r) * (r + p.r) {
            pellets.swap_remove(i);
            pellets.push(Pellet {
                pos: V::new(rng.range(20.0, AG_WORLD - 20.0), rng.range(20.0, AG_WORLD - 20.0)),
                r: rng.range(4.0, 8.0),
                color: rng.pick(&PELLET_COLORS),
            });
            gained += p.r * p.r * 0.85;
        }
    }
    gained
}

fn update_agar(st: &mut Agar, input: &Input, rng: &mut Rng, particles: &mut Vec<Particle>, dt: f64, time_ms: f64) {
    if st.over {
        return;
    }
    st.shake *= 0.88f64.powf(dt);
    // ผู้เล่น
    let mv = input.move_vec();
    if mv.len() > 0.01 {
        st.player_pos = st.player_pos + mv * agar_speed(st.player_r) * dt;
        st.player_pos.x = st.player_pos.x.clamp(st.player_r, AG_WORLD - st.player_r);
        st.player_pos.y = st.player_pos.y.clamp(st.player_r, AG_WORLD - st.player_r);
    }
    let g = agar_eat_pellets(st.player_pos, st.player_r, &mut st.pellets, rng);
    if g > 0.0 {
        st.player_r = (st.player_r * st.player_r + g).sqrt().min(240.0);
        st.eaten += 1;
    }

    // เซลล์ AI
    for ci in 0..st.cells.len() {
        let cell_pos = st.cells[ci].pos;
        let cell_r = st.cells[ci].r;
        let mut desired = V::zero();
        // หาเม็ดที่ใกล้ที่สุด
        let mut best_d = 480.0 * 480.0;
        let mut best_pos: Option<V> = None;
        for p in st.pellets.iter() {
            let d = cell_pos.dist2(p.pos);
            if d < best_d {
                best_d = d;
                best_pos = Some(p.pos);
            }
        }
        if let Some(p) = best_pos {
            desired = desired + (p - cell_pos).norm() * 0.9;
        }
        // หนีตัวใหญ่กว่า / ไล่ตัวเล็กกว่า
        let others: Vec<(V, f64)> = std::iter::once((st.player_pos, st.player_r))
            .chain(st.cells.iter().enumerate().filter(|(i, _)| *i != ci).map(|(_, c)| (c.pos, c.r)))
            .collect();
        for (opos, orr) in others.iter() {
            let d2 = cell_pos.dist2(*opos);
            let sum = cell_r + orr + 130.0;
            if d2 < sum * sum {
                if *orr > cell_r * 1.12 {
                    desired = desired + (cell_pos - *opos).norm() * 1.6;
                } else if cell_r > orr * 1.25 {
                    desired = desired + (*opos - cell_pos).norm() * 1.2;
                }
            }
        }
        if desired.len() < 0.01 {
            let h = st.cells[ci].heading + (rng.next() - 0.5) * 0.03 * dt;
            st.cells[ci].heading = h;
            desired = V::new(h.cos(), h.sin());
        }
        let sp = agar_speed(cell_r);
        let mut np = cell_pos + desired.norm() * sp * dt;
        np.x = np.x.clamp(cell_r, AG_WORLD - cell_r);
        np.y = np.y.clamp(cell_r, AG_WORLD - cell_r);
        st.cells[ci].pos = np;

        let g2 = agar_eat_pellets(np, cell_r, &mut st.pellets, rng);
        if g2 > 0.0 {
            let nr = (cell_r * cell_r + g2).sqrt().min(240.0);
            st.cells[ci].r = nr;
        }
    }

    // กินเซลล์กันเอง (AI vs AI)
    for i in 0..st.cells.len() {
        for j in 0..st.cells.len() {
            if i == j {
                continue;
            }
            let (pi, pj) = (st.cells[i].pos, st.cells[i].r);
            let (qi, qj) = (st.cells[j].pos, st.cells[j].r);
            if pj > qj * 1.12 && pi.dist2(qi) < (pj - qj * 0.25) * (pj - qj * 0.25) {
                let nr = (pj * pj + qj * qj * 0.8).sqrt().min(240.0);
                st.cells[i].r = nr;
                let name = st.cells[j].name;
                let color = st.cells[j].color;
                let r0 = rng.range(13.0, 22.0);
                st.cells[j] = random_cell(rng, name, color, r0);
                burst(particles, qi, 14, color, rng);
            }
        }
    }

    // ผู้เล่น vs เซลล์ AI
    for ci in 0..st.cells.len() {
        let cpos = st.cells[ci].pos;
        let cr = st.cells[ci].r;
        let d2 = st.player_pos.dist2(cpos);
        if st.player_r > cr * 1.12 && d2 < (st.player_r - cr * 0.25) * (st.player_r - cr * 0.25) {
            st.player_r = (st.player_r * st.player_r + cr * cr * 0.85).sqrt().min(240.0);
            st.eaten += 5;
            burst(particles, cpos, 22, st.cells[ci].color, rng);
            let name = st.cells[ci].name;
            let color = st.cells[ci].color;
            let r0 = rng.range(13.0, 22.0);
            st.cells[ci] = random_cell(rng, name, color, r0);
            st.shake = 5.0;
        } else if cr > st.player_r * 1.12 && d2 < (cr - st.player_r * 0.2) * (cr - st.player_r * 0.2) {
            st.over = true;
            burst(particles, st.player_pos, 30, "#fb7185", rng);
            return;
        }
    }

    // ไวรัส: ตัวใหญ่กว่าแตะแล้วตัวระเบิดเล็กลง
    if time_ms >= st.iframes_until {
        let mut vi = 0usize;
        while vi < st.viruses.len() {
            let vpos = st.viruses[vi].pos;
            if st.player_r > 27.0 && st.player_pos.dist2(vpos) < st.player_r * st.player_r * 0.85 {
                st.player_r = (st.player_r * 0.55).max(16.0);
                st.iframes_until = time_ms + 2400.0;
                st.shake = 10.0;
                burst(particles, st.player_pos, 24, "#4ade80", rng);
                st.viruses[vi].pos = V::new(rng.range(60.0, AG_WORLD - 60.0), rng.range(60.0, AG_WORLD - 60.0));
                break;
            }
            vi += 1;
        }
    }
}

fn draw_virus(ctx: &CanvasRenderingContext2d, pos: V, rot: f64) {
    let r_out = 27.0;
    let r_in = 20.0;
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(rot);
    ctx.set_fill_style(&JsValue::from_str("#22c55e"));
    ctx.begin_path();
    for i in 0..24 {
        let a = i as f64 * TAU / 24.0;
        let r = if i % 2 == 0 { r_out } else { r_in };
        let x = a.cos() * r;
        let y = a.sin() * r;
        if i == 0 {
            ctx.move_to(x, y);
        } else {
            ctx.line_to(x, y);
        }
    }
    ctx.close_path();
    ctx.fill();
    ctx.set_stroke_style(&JsValue::from_str("#14532d"));
    ctx.set_line_width(3.0);
    ctx.stroke();
    ctx.restore();
}

fn draw_agar(ctx: &CanvasRenderingContext2d, st: &Agar, cam: V, zoom: f64, time_ms: f64) {
    let left = cam.x - (W / 2.0) / zoom;
    let right = cam.x + (W / 2.0) / zoom;
    let top = cam.y - (H / 2.0) / zoom;
    let bottom = cam.y + (H / 2.0) / zoom;
    ctx.set_fill_style(&JsValue::from_str("#14532d"));
    ctx.fill_rect(0.0, 0.0, AG_WORLD, AG_WORLD);
    draw_grid(ctx, left.max(0.0), top.max(0.0), right.min(AG_WORLD), bottom.min(AG_WORLD), 100.0, "#bbf7d0", 0.10);
    ctx.set_stroke_style(&JsValue::from_str("#4ade80"));
    ctx.set_line_width(6.0);
    ctx.begin_path();
    ctx.move_to(0.0, 0.0);
    ctx.line_to(AG_WORLD, 0.0);
    ctx.line_to(AG_WORLD, AG_WORLD);
    ctx.line_to(0.0, AG_WORLD);
    ctx.close_path();
    ctx.stroke();

    for p in st.pellets.iter() {
        if p.pos.x < left - 20.0 || p.pos.x > right + 20.0 || p.pos.y < top - 20.0 || p.pos.y > bottom + 20.0 {
            continue;
        }
        circ(ctx, p.pos.x, p.pos.y, p.r, p.color, 0.95);
    }
    for v in st.viruses.iter() {
        if v.pos.x < left - 60.0 || v.pos.x > right + 60.0 || v.pos.y < top - 60.0 || v.pos.y > bottom + 60.0 {
            continue;
        }
        draw_virus(ctx, v.pos, time_ms * 0.0006 + v.pos.x);
    }

    let draw_cell = |pos: V, r: f64, color: &str, name: &str, is_player: bool, t: f64| {
        circ(ctx, pos.x, pos.y, r, color, 0.97);
        ring(ctx, pos.x, pos.y, r * 0.82, "#ffffff", (r * 0.08).max(1.5), 0.35);
        circ(ctx, pos.x - r * 0.3, pos.y - r * 0.35, r * 0.28, "#ffffff", 0.20);
        let frame = (((t / 170.0) + pos.x * 0.01) as usize) % 4;
        let px = (r * 2.0) / 16.0 * 0.62;
        draw_sprite(ctx, &SLIME_FRAMES[frame], pos.x - 8.0 * px, pos.y - 7.0 * px, px);
        let fs = (r * 0.42).clamp(10.0, 42.0);
        txt(ctx, name, pos.x, pos.y - r - fs * 0.7, fs, "#ffffff", 0.92, true);
        if is_player {
            ring(ctx, pos.x, pos.y, r + 3.0, "#ffffff", 2.5, 0.55);
        }
    };

    for c in st.cells.iter() {
        if c.pos.x < left - c.r - 40.0 || c.pos.x > right + c.r + 40.0 || c.pos.y < top - c.r - 40.0 || c.pos.y > bottom + c.r + 40.0 {
            continue;
        }
        draw_cell(c.pos, c.r, c.color, c.name, false, time_ms);
    }
    if !(time_ms < st.iframes_until && ((time_ms / 140.0) as usize) % 2 == 0) {
        draw_cell(st.player_pos, st.player_r, "#38bdf8", "คุณ", true, time_ms);
    }
}

// ------------------------------------------------------------------ Diep

const DIEP_WORLD: f64 = 1600.0;

struct Shape {
    pos: V,
    r: f64,
    hp: f64,
    max_hp: f64,
    sides: u32,
    color: &'static str,
    xp: f64,
    rot: f64,
}

struct Bullet {
    pos: V,
    vel: V,
    r: f64,
    dmg: f64,
    life: f64,
    enemy: bool,
}

struct TankAI {
    pos: V,
    aim: f64,
    heading: f64,
    hp: f64,
    max_hp: f64,
    cool: f64,
    wander: f64,
    color: &'static str,
    name: &'static str,
}

#[derive(Default)]
struct Diep {
    pos: V,
    aim: f64,
    hp: f64,
    level: i32,
    xp: f64,
    xp_total: f64,
    next_xp: f64,
    points: i32,
    dmg: f64,
    spd_lvl: i32,
    rate_lvl: i32,
    hp_lvl: i32,
    cool: f64,
    shake: f64,
    shapes: Vec<Shape>,
    bullets: Vec<Bullet>,
    tanks: Vec<TankAI>,
    kills: i64,
    over: bool,
}

fn diep_maxhp(st: &Diep) -> f64 {
    100.0 + st.hp_lvl as f64 * 25.0
}

fn spawn_shape(rng: &mut Rng, player_pos: V) -> Shape {
    let mut pos = V::new(rng.range(60.0, DIEP_WORLD - 60.0), rng.range(60.0, DIEP_WORLD - 60.0));
    for _ in 0..8 {
        if pos.dist2(player_pos) > 240.0 * 240.0 {
            break;
        }
        pos = V::new(rng.range(60.0, DIEP_WORLD - 60.0), rng.range(60.0, DIEP_WORLD - 60.0));
    }
    let roll = rng.next();
    let (sides, r, hp, xp, color): (u32, f64, f64, f64, &'static str) = if roll < 0.45 {
        (3, 17.0, 20.0, 10.0, "#facc15")
    } else if roll < 0.8 {
        (4, 21.0, 38.0, 18.0, "#fb923c")
    } else {
        (5, 28.0, 75.0, 35.0, "#f43f5e")
    };
    Shape { pos, r, hp, max_hp: hp, sides, color, xp, rot: rng.next() * TAU }
}

fn reset_tank(t: &mut TankAI, rng: &mut Rng, player_pos: V) {
    loop {
        let p = V::new(rng.range(90.0, DIEP_WORLD - 90.0), rng.range(90.0, DIEP_WORLD - 90.0));
        if p.dist2(player_pos) > 420.0 * 420.0 {
            t.pos = p;
            break;
        }
    }
    t.aim = rng.next() * TAU;
    t.heading = rng.next() * TAU;
    t.hp = 85.0;
    t.max_hp = 85.0;
    t.cool = 40.0;
    t.wander = 80.0;
}

impl Diep {
    fn reset(&mut self, rng: &mut Rng) {
        self.pos = V::new(DIEP_WORLD / 2.0, DIEP_WORLD / 2.0);
        self.aim = 0.0;
        self.hp = 100.0;
        self.level = 1;
        self.xp = 0.0;
        self.xp_total = 0.0;
        self.next_xp = 40.0;
        self.points = 0;
        self.dmg = 12.0;
        self.spd_lvl = 0;
        self.rate_lvl = 0;
        self.hp_lvl = 0;
        self.cool = 0.0;
        self.shake = 0.0;
        self.kills = 0;
        self.over = false;
        self.bullets.clear();
        self.shapes = Vec::with_capacity(42);
        for _ in 0..42 {
            let anchor = self.pos;
            self.shapes.push(spawn_shape(rng, anchor));
        }
        let names = ["รถถังแดง", "รถถังน้ำเงิน", "รถถังเขียว", "รถถังม่วง"];
        let colors = ["#ef4444", "#3b82f6", "#22c55e", "#a855f7"];
        self.tanks = Vec::with_capacity(names.len());
        for (i, n) in names.iter().enumerate() {
            let anchor = self.pos;
            let mut t = TankAI {
                pos: V::zero(),
                aim: 0.0,
                heading: 0.0,
                hp: 85.0,
                max_hp: 85.0,
                cool: 40.0,
                wander: 80.0,
                color: colors[i % colors.len()],
                name: n,
            };
            reset_tank(&mut t, rng, anchor);
            self.tanks.push(t);
        }
    }
    fn score(&self) -> f64 {
        self.level as f64 * 100.0 + self.xp_total + self.kills as f64 * 50.0
    }
    fn cam(&self) -> V {
        self.pos
    }
    fn zoom(&self) -> f64 {
        1.0
    }
}

fn fire_bullet(bullets: &mut Vec<Bullet>, from: V, aim: f64, speed: f64, dmg: f64, enemy: bool) {
    let dir = V::new(aim.cos(), aim.sin());
    bullets.push(Bullet {
        pos: from + dir * 38.0,
        vel: dir * speed,
        r: if enemy { 5.0 } else { 6.0 },
        dmg,
        life: 75.0,
        enemy,
    });
}

fn update_diep(st: &mut Diep, input: &Input, rng: &mut Rng, particles: &mut Vec<Particle>, dt: f64) {
    if st.over {
        return;
    }
    st.shake *= 0.88f64.powf(dt);
    if input.seen_pointer {
        st.aim = input.aim_angle();
    }
    let mv = input.move_vec();
    let move_speed = 3.1 + st.spd_lvl as f64 * 0.28;
    st.pos = st.pos + mv * move_speed * dt;
    st.pos.x = st.pos.x.clamp(28.0, DIEP_WORLD - 28.0);
    st.pos.y = st.pos.y.clamp(28.0, DIEP_WORLD - 28.0);

    // ฟื้นเลือดช้า ๆ
    let full = diep_maxhp(st);
    if st.hp < full {
        st.hp = (st.hp + 0.045 * dt).min(full);
    }

    // ยิง
    st.cool -= dt;
    if input.fire() && st.cool <= 0.0 {
        st.cool = (14.0 - st.rate_lvl as f64 * 1.6).max(4.0);
        fire_bullet(&mut st.bullets, st.pos, st.aim, 10.5, st.dmg, false);
        burst(particles, st.pos + V::new(st.aim.cos() * 40.0, st.aim.sin() * 40.0), 2, "#fde68a", rng);
    }

    // รถถังศัตรู
    for ti in 0..st.tanks.len() {
        let tpos = st.tanks[ti].pos;
        let d2 = tpos.dist2(st.pos);
        let dist = d2.sqrt();
        st.tanks[ti].wander -= dt;
        if st.tanks[ti].wander <= 0.0 {
            st.tanks[ti].wander = rng.range(70.0, 160.0);
            st.tanks[ti].heading += rng.range(-1.4, 1.4);
        }
        let mut heading = st.tanks[ti].heading;
        if dist < 240.0 {
            let away = tpos - st.pos;
            heading = away.y.atan2(away.x);
        } else if dist > 430.0 {
            let to_p = st.pos - tpos;
            heading = to_p.y.atan2(to_p.x);
        } else {
            heading = st.tanks[ti].heading + PI / 2.0;
        }
        st.tanks[ti].heading = heading;
        let mut np = tpos + V::new(heading.cos(), heading.sin()) * 2.3 * dt;
        np.x = np.x.clamp(30.0, DIEP_WORLD - 30.0);
        np.y = np.y.clamp(30.0, DIEP_WORLD - 30.0);
        st.tanks[ti].pos = np;
        if dist < 540.0 {
            let to_p = st.pos - np;
            st.tanks[ti].aim = to_p.y.atan2(to_p.x);
            st.tanks[ti].cool -= dt;
            if st.tanks[ti].cool <= 0.0 {
                st.tanks[ti].cool = rng.range(55.0, 85.0);
                let from = st.tanks[ti].pos;
                let aim = st.tanks[ti].aim;
                fire_bullet(&mut st.bullets, from, aim, 8.0, 8.0, true);
            }
        }
    }

    // กระสุน
    let mut bi = st.bullets.len();
    while bi > 0 {
        bi -= 1;
        let bpos = st.bullets[bi].pos;
        let bvel = st.bullets[bi].vel;
        let enemy = st.bullets[bi].enemy;
        let dmg = st.bullets[bi].dmg;
        let br = st.bullets[bi].r;
        st.bullets[bi].pos = bpos + bvel * dt;
        st.bullets[bi].life -= dt;
        let mut dead = st.bullets[bi].life <= 0.0
            || bpos.x < 0.0 || bpos.x > DIEP_WORLD || bpos.y < 0.0 || bpos.y > DIEP_WORLD;

        if !enemy && !dead {
            // ชนรูปทรง
            let mut si = st.shapes.len();
            while si > 0 {
                si -= 1;
                let spos = st.shapes[si].pos;
                let sr = st.shapes[si].r;
                if bpos.dist2(spos) < (br + sr) * (br + sr) {
                    st.shapes[si].hp -= dmg;
                    burst(particles, bpos, 4, st.shapes[si].color, rng);
                    dead = true;
                    if st.shapes[si].hp <= 0.0 {
                        let sxp = st.shapes[si].xp;
                        let scol = st.shapes[si].color;
                        burst(particles, spos, 18, scol, rng);
                        st.xp += sxp;
                        st.xp_total += sxp;
                        st.shapes.swap_remove(si);
                        let ppos = st.pos;
                        st.shapes.push(spawn_shape(rng, ppos));
                    }
                    break;
                }
            }
            // ชนรถถังศัตรู
            if !dead {
                for ti in 0..st.tanks.len() {
                    let tpos = st.tanks[ti].pos;
                    if bpos.dist2(tpos) < (br + 26.0) * (br + 26.0) {
                        st.tanks[ti].hp -= dmg;
                        burst(particles, bpos, 5, "#fca5a5", rng);
                        dead = true;
                        if st.tanks[ti].hp <= 0.0 {
                            burst(particles, tpos, 30, st.tanks[ti].color, rng);
                            st.kills += 1;
                            st.xp += 40.0;
                            st.xp_total += 40.0;
                            let ppos = st.pos;
                            reset_tank(&mut st.tanks[ti], rng, ppos);
                        }
                        break;
                    }
                }
            }
        } else if enemy && !dead {
            if bpos.dist2(st.pos) < (br + 25.0) * (br + 25.0) {
                st.hp -= dmg;
                st.shake = 7.0;
                burst(particles, bpos, 8, "#fb7185", rng);
                dead = true;
                if st.hp <= 0.0 {
                    st.hp = 0.0;
                    st.over = true;
                    burst(particles, st.pos, 36, "#f59e0b", rng);
                }
            }
        }
        if dead {
            st.bullets.remove(bi);
        }
        if st.over {
            return;
        }
    }

    // เลเวลอัพ
    while st.xp >= st.next_xp {
        st.xp -= st.next_xp;
        st.next_xp *= 1.35;
        st.level += 1;
        st.points += 1;
        let full2 = diep_maxhp(st);
        st.hp = (st.hp + 25.0).min(full2);
        burst(particles, st.pos, 26, "#fde68a", rng);
    }
}

fn poly(ctx: &CanvasRenderingContext2d, pos: V, r: f64, sides: u32, rot: f64, color: &str) {
    ctx.set_fill_style(&JsValue::from_str(color));
    ctx.begin_path();
    for i in 0..sides {
        let a = rot + i as f64 * TAU / sides as f64;
        let x = pos.x + a.cos() * r;
        let y = pos.y + a.sin() * r;
        if i == 0 {
            ctx.move_to(x, y);
        } else {
            ctx.line_to(x, y);
        }
    }
    ctx.close_path();
    ctx.fill();
    ctx.set_stroke_style(&JsValue::from_str("#0f172a"));
    ctx.set_line_width(3.0);
    ctx.stroke();
}

fn draw_tank(ctx: &CanvasRenderingContext2d, pos: V, aim: f64, color: &str, radius: f64) {
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(aim);
    ctx.set_fill_style(&JsValue::from_str("#1e293b"));
    ctx.fill_rect(radius * 0.4, -radius * 0.24, radius * 1.25, radius * 0.48);
    ctx.restore();
    circ(ctx, pos.x, pos.y, radius, color, 1.0);
    ring(ctx, pos.x, pos.y, radius, "#0f172a", 4.0, 0.85);
    circ(ctx, pos.x, pos.y, radius * 0.45, "#ffffff", 0.35);
}

fn draw_diep(ctx: &CanvasRenderingContext2d, st: &Diep, cam: V, zoom: f64) {
    let left = cam.x - (W / 2.0) / zoom;
    let right = cam.x + (W / 2.0) / zoom;
    let top = cam.y - (H / 2.0) / zoom;
    let bottom = cam.y + (H / 2.0) / zoom;
    ctx.set_fill_style(&JsValue::from_str("#0c1a2e"));
    ctx.fill_rect(left, top, right - left, bottom - top);
    draw_grid(ctx, left.max(0.0), top.max(0.0), right.min(DIEP_WORLD), bottom.min(DIEP_WORLD), 80.0, "#38bdf8", 0.12);
    ctx.set_stroke_style(&JsValue::from_str("#38bdf8"));
    ctx.set_line_width(6.0);
    ctx.begin_path();
    ctx.move_to(0.0, 0.0);
    ctx.line_to(DIEP_WORLD, 0.0);
    ctx.line_to(DIEP_WORLD, DIEP_WORLD);
    ctx.line_to(0.0, DIEP_WORLD);
    ctx.close_path();
    ctx.stroke();

    for s in st.shapes.iter() {
        if s.pos.x < left - 60.0 || s.pos.x > right + 60.0 || s.pos.y < top - 60.0 || s.pos.y > bottom + 60.0 {
            continue;
        }
        poly(ctx, s.pos, s.r, s.sides, s.rot, s.color);
        if s.hp < s.max_hp {
            let w = s.r * 2.0;
            ctx.set_fill_style(&JsValue::from_str("rgba(15,23,42,.8)"));
            ctx.fill_rect(s.pos.x - s.r, s.pos.y - s.r - 12.0, w, 6.0);
            ctx.set_fill_style(&JsValue::from_str("#4ade80"));
            ctx.fill_rect(s.pos.x - s.r, s.pos.y - s.r - 12.0, w * (s.hp / s.max_hp).clamp(0.0, 1.0), 6.0);
        }
    }

    for b in st.bullets.iter() {
        circ(ctx, b.pos.x, b.pos.y, b.r, if b.enemy { "#f87171" } else { "#fde68a" }, 1.0);
    }

    for t in st.tanks.iter() {
        if t.pos.x < left - 80.0 || t.pos.x > right + 80.0 || t.pos.y < top - 80.0 || t.pos.y > bottom + 80.0 {
            continue;
        }
        draw_tank(ctx, t.pos, t.aim, t.color, 26.0);
        txt(ctx, t.name, t.pos.x, t.pos.y - 42.0, 15.0, "#ffffff", 0.9, true);
        if t.hp < t.max_hp {
            ctx.set_fill_style(&JsValue::from_str("rgba(15,23,42,.8)"));
            ctx.fill_rect(t.pos.x - 26.0, t.pos.y - 38.0, 52.0, 6.0);
            ctx.set_fill_style(&JsValue::from_str("#f87171"));
            ctx.fill_rect(t.pos.x - 26.0, t.pos.y - 38.0, 52.0 * (t.hp / t.max_hp).clamp(0.0, 1.0), 6.0);
        }
    }

    if !st.over {
        draw_tank(ctx, st.pos, st.aim, "#38bdf8", 27.0);
        let w = 64.0;
        ctx.set_fill_style(&JsValue::from_str("rgba(15,23,42,.85)"));
        ctx.fill_rect(st.pos.x - w / 2.0, st.pos.y - 48.0, w, 8.0);
        ctx.set_fill_style(&JsValue::from_str("#4ade80"));
        ctx.fill_rect(st.pos.x - w / 2.0, st.pos.y - 48.0, w * (st.hp / diep_maxhp(st)).clamp(0.0, 1.0), 8.0);
        txt(ctx, &format!("Lv.{}", st.level), st.pos.x, st.pos.y - 62.0, 16.0, "#ffffff", 0.95, true);
    }
}

// ------------------------------------------------------------------ engine

#[derive(Clone, Copy, PartialEq)]
enum Mode {
    Menu,
    Slither,
    Agar,
    Diep,
}

struct Engine {
    mode: Mode,
    paused: bool,
    over_shown: bool,
    canvas: HtmlCanvasElement,
    ctx: CanvasRenderingContext2d,
    hero_ctx: CanvasRenderingContext2d,
    menu_el: HtmlElement,
    game_el: HtmlElement,
    hud_title: HtmlElement,
    hud_score: HtmlElement,
    hud_sub: HtmlElement,
    help_el: HtmlElement,
    over_el: HtmlElement,
    over_text: HtmlElement,
    boost_btn: HtmlElement,
    upgrade_bar: HtmlElement,
    up_points: HtmlElement,
    pause_btn: HtmlElement,
    best_slither: HtmlElement,
    best_agar: HtmlElement,
    best_diep: HtmlElement,
    input: Input,
    rng: Rng,
    particles: Vec<Particle>,
    slither: Slither,
    agar: Agar,
    diep: Diep,
    last_ts: f64,
    time_ms: f64,
}

impl Engine {
    fn new() -> Engine {
        let canvas: HtmlCanvasElement = el("gameCanvas").dyn_into().expect("gameCanvas");
        let ctx_any = canvas.get_context("2d").expect("get_context").expect("2d context");
        let ctx: CanvasRenderingContext2d = ctx_any.dyn_into().expect("ctx2d");
        let hero: HtmlCanvasElement = el("heroCanvas").dyn_into().expect("heroCanvas");
        let hero_any = hero.get_context("2d").expect("hero ctx").expect("2d context");
        let hero_ctx: CanvasRenderingContext2d = hero_any.dyn_into().expect("hero ctx2d");
        let seed = (js_sys::Date::now() as u64) ^ 0x9E3779B97F4A7C15;
        Engine {
            mode: Mode::Menu,
            paused: false,
            over_shown: false,
            canvas,
            ctx,
            hero_ctx,
            menu_el: el("menuScreen"),
            game_el: el("gameScreen"),
            hud_title: el("hudTitle"),
            hud_score: el("hudScore"),
            hud_sub: el("hudSub"),
            help_el: el("helpText"),
            over_el: el("overPanel"),
            over_text: el("overText"),
            boost_btn: el("boostBtn"),
            upgrade_bar: el("upgradeBar"),
            up_points: el("upPoints"),
            pause_btn: el("btnPause"),
            best_slither: el("bestSlither"),
            best_agar: el("bestAgar"),
            best_diep: el("bestDiep"),
            input: Input::new(),
            rng: Rng::new(seed),
            particles: Vec::new(),
            slither: Slither::default(),
            agar: Agar::default(),
            diep: Diep::default(),
            last_ts: 0.0,
            time_ms: 0.0,
        }
    }

    fn refresh_best_labels(&self) {
        let s = best_of("haruio.best.slither");
        let a = best_of("haruio.best.agar");
        let d = best_of("haruio.best.diep");
        set_text(&self.best_slither, &if s > 0 { format!("🏆 สถิติ: {} คะแนน", s) } else { "🏆 สถิติ: —".to_string() });
        set_text(&self.best_agar, &if a > 0 { format!("🏆 สถิติ: {} คะแนน", a) } else { "🏆 สถิติ: —".to_string() });
        set_text(&self.best_diep, &if d > 0 { format!("🏆 สถิติ: {} คะแนน", d) } else { "🏆 สถิติ: —".to_string() });
    }

    fn start_game(&mut self, mode: Mode) {
        self.mode = mode;
        self.paused = false;
        self.over_shown = false;
        self.particles.clear();
        match mode {
            Mode::Slither => {
                self.slither.reset(&mut self.rng);
                set_text(&self.hud_title, "🐍 งูยาวทะลวงโลก");
                set_text(&self.help_el, "เมาส์/นิ้ว: เลี้ยวตามทิศที่ชี้ · WASD/ลูกศร: เลี้ยว · Shift หรือปุ่ม BOOST: เร่ง · อย่าชนงูตัวอื่นและอย่าออกนอกวง!");
                show(&self.boost_btn, "inline-block");
                hide(&self.upgrade_bar);
            }
            Mode::Agar => {
                self.agar.reset(&mut self.rng);
                set_text(&self.hud_title, "🫧 เซลล์ยักษ์กลืนโลก");
                set_text(&self.help_el, "ลากนิ้ว/เมาส์ค้าง: เคลื่อนที่ไปทางที่ลาก · WASD/ลูกศร: เคลื่อนที่ · ตัวใหญ่ขึ้นเรื่อย ๆ อย่าให้เซลล์ใหญ่กว่ากลืน!");
                hide(&self.boost_btn);
                hide(&self.upgrade_bar);
            }
            Mode::Diep => {
                self.diep.reset(&mut self.rng);
                set_text(&self.hud_title, "🛡️ รถถังคึกคะนอง");
                set_text(&self.help_el, "WASD/ลูกศร หรือลากนิ้ว: ขับรถถัง · เมาส์เล็งเป้า คลิกค้าง/Space/ปุ่มยิง: ยิง · เก็บ XP เลเวลอัพแล้วกดอัปเกรดด้านล่าง!");
                hide(&self.boost_btn);
                show(&self.upgrade_bar, "inline");
            }
            Mode::Menu => {}
        }
        let _ = self.over_el.set_attribute("hidden", "");
        set_text(&self.pause_btn, "พัก ⏸");
        hide(&self.menu_el);
        show(&self.game_el, "block");
        self.update_hud();
    }

    fn back_to_menu(&mut self) {
        self.mode = Mode::Menu;
        self.paused = false;
        let _ = self.over_el.set_attribute("hidden", "");
        hide(&self.game_el);
        show(&self.menu_el, "block");
        self.refresh_best_labels();
    }

    fn toggle_pause(&mut self) {
        if self.mode == Mode::Menu {
            return;
        }
        self.paused = !self.paused;
        set_text(&self.pause_btn, if self.paused { "เล่นต่อ ▶" } else { "พัก ⏸" });
    }

    fn restart(&mut self) {
        let m = self.mode;
        if m != Mode::Menu {
            self.start_game(m);
        }
    }

    fn apply_upgrade(&mut self, kind: u8) {
        if self.mode != Mode::Diep || self.diep.points <= 0 {
            return;
        }
        self.diep.points -= 1;
        match kind {
            0 => self.diep.dmg += 4.0,
            1 => self.diep.spd_lvl += 1,
            _ => {
                self.diep.hp_lvl += 1;
                self.diep.hp = (self.diep.hp + 30.0).min(diep_maxhp(&self.diep));
            }
        }
        self.update_hud();
    }

    fn score(&self) -> f64 {
        match self.mode {
            Mode::Slither => self.slither.score(),
            Mode::Agar => self.agar.score(),
            Mode::Diep => self.diep.score(),
            Mode::Menu => 0.0,
        }
    }

    fn is_over(&self) -> bool {
        match self.mode {
            Mode::Slither => self.slither.over,
            Mode::Agar => self.agar.over,
            Mode::Diep => self.diep.over,
            Mode::Menu => false,
        }
    }

    fn save_best(&self) {
        let (key, val) = match self.mode {
            Mode::Slither => ("haruio.best.slither", self.score() as i64),
            Mode::Agar => ("haruio.best.agar", self.score() as i64),
            Mode::Diep => ("haruio.best.diep", self.score() as i64),
            Mode::Menu => return,
        };
        if val > best_of(key) {
            storage_set(key, &val.to_string());
        }
    }

    fn update_hud(&self) {
        match self.mode {
            Mode::Slither => {
                set_text(&self.hud_score, &format!("⭐ {} คะแนน", self.score() as i64));
                set_text(&self.hud_sub, &format!("🐍 ยาว {} · กิน {} ลูก", self.slither.len as i64, self.slither.eaten));
            }
            Mode::Agar => {
                set_text(&self.hud_score, &format!("⭐ {} คะแนน", self.score() as i64));
                set_text(&self.hud_sub, &format!("🫧 รัศมี {} · กิน {} จุด", self.agar.player_r as i64, self.agar.eaten));
            }
            Mode::Diep => {
                set_text(&self.hud_score, &format!("⭐ {} คะแนน", self.score() as i64));
                set_text(
                    &self.hud_sub,
                    &format!("Lv.{} · ❤️ {}/{} · 💥 {}", self.diep.level, self.diep.hp.max(0.0) as i64, diep_maxhp(&self.diep) as i64, self.diep.dmg as i64),
                );
                set_text(&self.up_points, &format!("แต้มอัปเกรด: {}", self.diep.points));
            }
            Mode::Menu => {}
        }
    }

    fn client_to_logical(&self, client_x: f64, client_y: f64) -> V {
        let rect = self.canvas.get_bounding_client_rect();
        let w = rect.width();
        if w <= 0.0 {
            return V::new(CX, CY);
        }
        V::new((client_x - rect.x()) * W / w, (client_y - rect.y()) * H / rect.height())
    }

    fn tick(&mut self, ts: f64) {
        let dt_raw = if self.last_ts > 0.0 { (ts - self.last_ts) / 16.667 } else { 1.0 };
        self.last_ts = ts;
        let dt = dt_raw.clamp(0.2, 2.5);
        self.time_ms += dt * 16.667;

        if !self.paused {
            match self.mode {
                Mode::Menu => {}
                Mode::Slither => update_slither(&mut self.slither, &self.input, &mut self.rng, &mut self.particles, dt),
                Mode::Agar => update_agar(&mut self.agar, &self.input, &mut self.rng, &mut self.particles, dt, self.time_ms),
                Mode::Diep => update_diep(&mut self.diep, &self.input, &mut self.rng, &mut self.particles, dt),
            }
            update_particles(&mut self.particles, dt);
            if self.mode != Mode::Menu {
                self.update_hud();
            }
            if self.is_over() && !self.over_shown {
                self.over_shown = true;
                self.save_best();
                let d = self.score() as i64;
                let extra = match self.mode {
                    Mode::Slither => format!("กินลูกแก้วได้ {} ลูก", self.slither.eaten),
                    Mode::Agar => format!("รัศมีสูงสุด {} · กินไป {} อย่าง", self.agar.player_r as i64, self.agar.eaten),
                    Mode::Diep => format!("เลเวล {} · ยิงรถถังแตก {} คัน", self.diep.level, self.diep.kills),
                    Mode::Menu => String::new(),
                };
                let best = match self.mode {
                    Mode::Slither => best_of("haruio.best.slither"),
                    Mode::Agar => best_of("haruio.best.agar"),
                    Mode::Diep => best_of("haruio.best.diep"),
                    Mode::Menu => 0,
                };
                set_text(&self.over_text, &format!("คะแนน {} · {} · สถิติสูงสุด {} คะแนน", d, extra, best));
                let _ = self.over_el.remove_attribute("hidden");
                self.refresh_best_labels();
            }
        }
        self.draw();
    }

    fn draw(&mut self) {
        if self.mode == Mode::Menu {
            self.draw_menu_hero();
            return;
        }
        let ctx = &self.ctx;
        ctx.set_transform(1.0, 0.0, 0.0, 1.0, 0.0, 0.0);
        ctx.set_global_alpha(1.0);
        ctx.set_fill_style(&JsValue::from_str("#0b1220"));
        ctx.fill_rect(0.0, 0.0, W, H);

        let shake_amt = match self.mode {
            Mode::Agar => self.agar.shake,
            Mode::Diep => self.diep.shake,
            _ => 0.0,
        };
        let (sx, sy) = if shake_amt > 0.3 {
            ((self.rng.next() - 0.5) * shake_amt, (self.rng.next() - 0.5) * shake_amt)
        } else {
            (0.0, 0.0)
        };

        let (cam, zoom) = match self.mode {
            Mode::Slither => (self.slither.cam(), self.slither.zoom()),
            Mode::Agar => (self.agar.cam(), self.agar.zoom()),
            Mode::Diep => (self.diep.cam(), self.diep.zoom()),
            Mode::Menu => (V::zero(), 1.0),
        };
        ctx.set_transform(zoom, 0.0, 0.0, zoom, CX - cam.x * zoom + sx, CY - cam.y * zoom + sy);

        match self.mode {
            Mode::Slither => draw_slither(ctx, &self.slither, cam, zoom, self.time_ms),
            Mode::Agar => draw_agar(ctx, &self.agar, cam, zoom, self.time_ms),
            Mode::Diep => draw_diep(ctx, &self.diep, cam, zoom),
            Mode::Menu => {}
        }
        draw_particles(ctx, &self.particles);

        ctx.set_transform(1.0, 0.0, 0.0, 1.0, 0.0, 0.0);
        if self.mode == Mode::Slither || self.mode == Mode::Agar {
            draw_minimap(ctx, self.mode, &self.slither, &self.agar);
        }
        if self.paused {
            ctx.set_fill_style(&JsValue::from_str("rgba(2,6,23,.55)"));
            ctx.fill_rect(0.0, 0.0, W, H);
            txt(ctx, "⏸ พักอยู่ — กดปุ่มเล่นต่อ หรือปุ่ม P", CX, CY, 30.0, "#ffffff", 1.0, true);
        }
    }

    fn draw_menu_hero(&mut self) {
        let ctx = &self.hero_ctx;
        ctx.set_transform(1.0, 0.0, 0.0, 1.0, 0.0, 0.0);
        ctx.clear_rect(0.0, 0.0, 300.0, 170.0);
        // เงาใต้ตัว
        ctx.save();
        ctx.translate(150.0, 148.0);
        ctx.scale(1.0, 0.32);
        ctx.set_global_alpha(0.35);
        ctx.set_fill_style(&JsValue::from_str("#000000"));
        ctx.begin_path();
        ctx.arc(0.0, 0.0, 52.0, 0.0, TAU);
        ctx.fill();
        ctx.restore();
        ctx.set_global_alpha(1.0);
        let bounce = ((self.time_ms * 0.006).sin() * 5.0).abs();
        let frame = ((self.time_ms / 170.0) as usize) % 4;
        let px = 6.0;
        draw_sprite(ctx, &SLIME_FRAMES[frame], 150.0 - 8.0 * px, 148.0 - 14.0 * px - bounce, px);
        //ประกายดาวลอยขึ้นลง
        for i in 0..6 {
            let phase = self.time_ms * 0.002 + i as f64 * 1.7;
            let sx = 60.0 + i as f64 * 38.0 + phase.sin() * 6.0;
            let sy = 60.0 + (phase.cos() * 22.0);
            let r = 2.5 + (phase.sin() * 1.5).abs();
            circ(ctx, sx, sy, r, "#fbbf24", 0.85);
        }
    }
}


fn draw_minimap(ctx: &CanvasRenderingContext2d, mode: Mode, slither: &Slither, agar: &Agar) {
    let (cx0, cy0, span) = match mode {
        Mode::Slither => (SL_CENTER.x, SL_CENTER.y, SL_R * 2.0),
        Mode::Agar => (AG_WORLD / 2.0, AG_WORLD / 2.0, AG_WORLD),
        _ => return,
    };
    let mw = 132.0;
    let mh = 132.0;
    let x0 = W - mw - 14.0;
    let y0 = H - mh - 14.0;
    ctx.set_global_alpha(0.72);
    ctx.set_fill_style(&JsValue::from_str("#0f172a"));
    ctx.fill_rect(x0, y0, mw, mh);
    ctx.set_global_alpha(1.0);
    let to_map = |p: V| -> V {
        V::new(
            x0 + (p.x - (cx0 - span / 2.0)) / span * mw,
            y0 + (p.y - (cy0 - span / 2.0)) / span * mh,
        )
    };
    match mode {
        Mode::Slither => {
            for s in slither.snakes.iter() {
                if let Some(h) = s.trail.first() {
                    let m = to_map(*h);
                    circ(ctx, m.x, m.y, 3.0, s.color, 0.9);
                }
            }
            if let Some(h) = slither.trail.first() {
                let m = to_map(*h);
                circ(ctx, m.x, m.y, 4.0, "#ffffff", 1.0);
            }
        }
        Mode::Agar => {
            for c in agar.cells.iter() {
                let m = to_map(c.pos);
                circ(ctx, m.x, m.y, 3.0, c.color, 0.9);
            }
            let m = to_map(agar.player_pos);
            circ(ctx, m.x, m.y, 4.0, "#ffffff", 1.0);
        }
        _ => {}
    }
    ctx.set_stroke_style(&JsValue::from_str("rgba(148,163,184,.5)"));
    ctx.set_line_width(1.0);
    ctx.stroke_rect(x0, y0, mw, mh);
}

// ------------------------------------------------------------------ wiring

fn on_click(engine: &Rc<RefCell<Engine>>, id: &str, f: fn(&mut Engine)) {
    let target = el(id);
    let ec = engine.clone();
    let cb = Closure::wrap(
        Box::new(move |_evt: web_sys::Event| {
            f(&mut ec.borrow_mut());
        }) as Box<dyn FnMut(web_sys::Event)>,
    );
    target
        .add_event_listener_with_callback("click", cb.as_ref().unchecked_ref())
        .expect("click listener");
    cb.forget();
}

fn go_slither(e: &mut Engine) {
    e.start_game(Mode::Slither);
}
fn go_agar(e: &mut Engine) {
    e.start_game(Mode::Agar);
}
fn go_diep(e: &mut Engine) {
    e.start_game(Mode::Diep);
}
fn go_back(e: &mut Engine) {
    e.back_to_menu();
}
fn go_restart(e: &mut Engine) {
    e.restart();
}
fn go_pause(e: &mut Engine) {
    e.toggle_pause();
}
fn up_dmg(e: &mut Engine) {
    e.apply_upgrade(0);
}
fn up_spd(e: &mut Engine) {
    e.apply_upgrade(1);
}
fn up_hp(e: &mut Engine) {
    e.apply_upgrade(2);
}

fn attach(engine: &Rc<RefCell<Engine>>) {
    on_click(engine, "btnSlither", go_slither);
    on_click(engine, "btnAgar", go_agar);
    on_click(engine, "btnDiep", go_diep);
    on_click(engine, "btnBack", go_back);
    on_click(engine, "btnRestart", go_restart);
    on_click(engine, "btnAgain", go_restart);
    on_click(engine, "btnPause", go_pause);
    on_click(engine, "upDmg", up_dmg);
    on_click(engine, "upSpd", up_spd);
    on_click(engine, "upHp", up_hp);

    // Pointer บนcanvas
    let canvas_el = el("gameCanvas");
    {
        let ec = engine.clone();
        let cb = Closure::wrap(
            Box::new(move |evt: PointerEvent| {
                evt.prevent_default();
                let mut eng = ec.borrow_mut();
                let pos = eng.client_to_logical(evt.client_x() as f64, evt.client_y() as f64);
                eng.input.aim = pos;
                eng.input.seen_pointer = true;
                eng.input.pointers.insert(evt.pointer_id(), PointerInfo { pos, start: pos });
                if evt.pointer_type() == "mouse" {
                    eng.input.mouse_down = true;
                }
            }) as Box<dyn FnMut(PointerEvent)>,
        );
        canvas_el
            .add_event_listener_with_callback("pointerdown", cb.as_ref().unchecked_ref())
            .expect("pointerdown");
        cb.forget();
    }
    {
        let ec = engine.clone();
        let cb = Closure::wrap(
            Box::new(move |evt: PointerEvent| {
                let mut eng = ec.borrow_mut();
                let pos = eng.client_to_logical(evt.client_x() as f64, evt.client_y() as f64);
                eng.input.aim = pos;
                eng.input.seen_pointer = true;
                if let Some(p) = eng.input.pointers.get_mut(&evt.pointer_id()) {
                    p.pos = pos;
                } else if evt.pointer_type() == "mouse" {
                    eng.input.pointers.insert(evt.pointer_id(), PointerInfo { pos, start: pos });
                }
            }) as Box<dyn FnMut(PointerEvent)>,
        );
        canvas_el
            .add_event_listener_with_callback("pointermove", cb.as_ref().unchecked_ref())
            .expect("pointermove");
        cb.forget();
    }
    for ev_name in ["pointerup", "pointercancel"] {
        let ec = engine.clone();
        let cb = Closure::wrap(
            Box::new(move |evt: PointerEvent| {
                let mut eng = ec.borrow_mut();
                eng.input.pointers.remove(&evt.pointer_id());
                if evt.pointer_type() == "mouse" {
                    eng.input.mouse_down = false;
                }
            }) as Box<dyn FnMut(PointerEvent)>,
        );
        canvas_el
            .add_event_listener_with_callback(ev_name, cb.as_ref().unchecked_ref())
            .expect("pointerup");
        cb.forget();
    }
    {
        let ec = engine.clone();
        let cb = Closure::wrap(
            Box::new(move |evt: PointerEvent| {
                let mut eng = ec.borrow_mut();
                if evt.pointer_type() == "mouse" {
                    eng.input.mouse_down = false;
                }
            }) as Box<dyn FnMut(PointerEvent)>,
        );
        canvas_el
            .add_event_listener_with_callback("pointerleave", cb.as_ref().unchecked_ref())
            .expect("pointerleave");
        cb.forget();
    }

    // ปุ่มกดค้าง (boost / ยิง)
    let boost_el = el("boostBtn");
    for (name, down) in [("pointerdown", true), ("pointerup", false), ("pointerleave", false), ("pointercancel", false)] {
        let ec = engine.clone();
        let cb = Closure::wrap(
            Box::new(move |evt: PointerEvent| {
                evt.prevent_default();
                let mut eng = ec.borrow_mut();
                eng.input.boost_btn = down;
                eng.input.fire_btn = down;
            }) as Box<dyn FnMut(PointerEvent)>,
        );
        boost_el
            .add_event_listener_with_callback(name, cb.as_ref().unchecked_ref())
            .expect("boost pointer");
        cb.forget();
        let _ = down;
    }

    // คีย์บอร์ด
    {
        let ec = engine.clone();
        let cb = Closure::wrap(
            Box::new(move |evt: KeyboardEvent| {
                let code = evt.code();
                if code == "Space" || code.starts_with("Arrow") {
                    evt.prevent_default();
                }
                let mut eng = ec.borrow_mut();
                if code == "KeyP" && !evt.repeat() {
                    eng.toggle_pause();
                    return;
                }
                eng.input.keys.insert(code);
            }) as Box<dyn FnMut(KeyboardEvent)>,
        );
        window()
            .add_event_listener_with_callback("keydown", cb.as_ref().unchecked_ref())
            .expect("keydown");
        cb.forget();
    }
    {
        let ec = engine.clone();
        let cb = Closure::wrap(
            Box::new(move |evt: KeyboardEvent| {
                let code = evt.code();
                ec.borrow_mut().input.keys.remove(&code);
            }) as Box<dyn FnMut(KeyboardEvent)>,
        );
        window()
            .add_event_listener_with_callback("keyup", cb.as_ref().unchecked_ref())
            .expect("keyup");
        cb.forget();
    }
}

#[wasm_bindgen(start)]
pub fn main() {
    let engine = Rc::new(RefCell::new(Engine::new()));
    engine.borrow_mut().refresh_best_labels();
    attach(&engine);

    let f = Rc::new(RefCell::new(None::<Closure<dyn FnMut(f64)>>));
    let g = f.clone();
    let ec = engine.clone();
    let cb = Closure::wrap(
        Box::new(move |ts: f64| {
            ec.borrow_mut().tick(ts);
            let _ = window().request_animation_frame(g.borrow().as_ref().unwrap().as_ref().unchecked_ref());
        }) as Box<dyn FnMut(f64)>,
    );
    *f.borrow_mut() = Some(cb);
    let _ = window().request_animation_frame(f.borrow().as_ref().unwrap().as_ref().unchecked_ref());
}
