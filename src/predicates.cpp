// SPDX-License-Identifier: MIT
// Banxu Nest: small, allocation-free 2D predicates. No host imports.
// The two rings are packed as adjacent [x,y] pairs in arena(), in mm.
// Only simple rings enter conflict(); hole nesting is intentionally disabled.
namespace bx {
struct Point {
  double x, y;
};
constexpr int kLimit = 4096;
constexpr double kEps = 1.e-8;
static Point points[2 * kLimit];

inline double min(double a, double b) { return a < b ? a : b; }
inline double max(double a, double b) { return a > b ? a : b; }
inline double abs(double a) { return a < 0 ? -a : a; }
inline double sq(double a) { return a * a; }
inline Point shift(Point p, double x, double y) { return {p.x + x, p.y + y}; }
inline double dot(Point a, Point b, Point p) {
  return (b.x - a.x) * (p.x - a.x) + (b.y - a.y) * (p.y - a.y);
}
inline double cross(Point a, Point b, Point p) {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}
inline double dist2(Point a, Point b, Point p) {
  double d = dot(a, b, p), l = dot(a, b, b);
  if (d <= 0 || l == 0) return sq(p.x - a.x) + sq(p.y - a.y);
  if (d >= l) return sq(p.x - b.x) + sq(p.y - b.y);
  return sq(cross(a, b, p)) / l;
}

inline bool near(Point a, Point b, Point c, Point d, double gap) {
  double g = max(gap, kEps);
  if (max(a.x, b.x) + g < min(c.x, d.x) || max(c.x, d.x) + g < min(a.x, b.x) ||
      max(a.y, b.y) + g < min(c.y, d.y) || max(c.y, d.y) + g < min(a.y, b.y))
    return false;
  double u = cross(a, b, c), v = cross(a, b, d);
  if ((u < 0) != (v < 0)) {
    double s = cross(c, d, a), t = cross(c, d, b);
    if ((s < 0) != (t < 0)) return true;
  }
  // A collinear contact has zero distance. Positive clearances allow
  // equality, with an absolute tolerance of 1e-8 millimetres.
  double threshold = sq(max(kEps, gap - kEps));
  return dist2(a, b, c) < threshold || dist2(a, b, d) < threshold ||
         dist2(c, d, a) < threshold || dist2(c, d, b) < threshold;
}

// The even-odd test is only used after ruling out boundary contact.
inline bool inside(const Point* ring, int n, Point p) {
  bool in = false;
  for (int i = 0, j = n - 1; i < n; j = i++) {
    Point a = ring[j], b = ring[i];
    if ((a.y > p.y) != (b.y > p.y) &&
        p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x)
      in = !in;
  }
  return in;
}

extern "C" {
Point* arena() { return points; }
int limit() { return kLimit; }

int simple(int n) {
  if (n < 3 || n > kLimit) return 0;
  for (int i = 0; i < n; ++i) {
    Point a = points[i], b = points[(i + 1) % n], pre = points[(i + n - 1) % n];
    if (dot(a, b, b) <= sq(kEps)) return 0;
    if (dot(a, b, pre) > 0 &&
        (dist2(a, b, pre) < sq(kEps) || dist2(a, pre, b) < sq(kEps)))
      return 0;
    for (int j = i + 2; j < n; ++j) {
      if (i == 0 && j == n - 1) continue;
      if (near(a, b, points[j], points[(j + 1) % n], 0)) return 0;
    }
  }
  return 1;
}

// Returns 0 apart, 1 intersecting/too close, 2 first inside second,
// 3 second inside first. Invalid counts fail closed.
int relation(int n, int m, double dx, double dy, double gap) {
  if (n < 3 || m < 3 || n > kLimit || m > kLimit || !(gap >= 0)) return 1;
  const Point* a = points;
  const Point* b = points + n;
  for (int i = 0, prev = n - 1; i < n; prev = i++) {
    Point p = a[prev], q = a[i];
    for (int j = 0, k = m - 1; j < m; k = j++) {
      if (near(p, q, shift(b[k], dx, dy), shift(b[j], dx, dy), gap)) return 1;
    }
  }
  if (inside(b, m, shift(a[0], -dx, -dy))) return 2;
  if (inside(a, n, shift(b[0], dx, dy))) return 3;
  return 0;
}
}
}  // namespace bx
