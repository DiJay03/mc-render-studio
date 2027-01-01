import java.util.*;
import java.util.function.*;
import java.util.stream.*;
public class Mini {
    enum Kind { SMALL, BIG; int size() { return this == BIG ? 8 : 2; } }
    record Box(String name, float width, Kind kind) {}
    interface Shape { float area(); default String label() { return "Form " + area(); } }
    static class Square implements Shape { final float a; Square(float a) { this.a = a; } public float area() { return a * a; } }
    static final Map<String, Integer> COUNTS = new LinkedHashMap<>();
    static { COUNTS.put("kuh", 3); COUNTS.put("huhn", 2); }
    int value;
    static int loop(int n) { int s = 0; for (int i = 1; i <= n; i++) { if (i % 3 == 0) continue; s += i; } return s; }
    static String text(float w) { Box b = new Box("korn", w, Kind.BIG); return b.name() + "#" + b.kind().size() + "/" + b.width(); }
    static float shape() { Shape s = new Square(1.5f); return s.area(); }
    static int streams() { return IntStream.range(0, 5).map(i -> i * i).sum() + COUNTS.values().stream().mapToInt(i -> i).sum(); }
    static List<String> names() { List<String> l = new ArrayList<>(); COUNTS.forEach((k, v) -> l.add(k + v)); Collections.reverse(l); return l; }
    static int choose(String s) { switch (s) { case "a": return 1; case "kuh": return 7; default: return -1; } }
    static int caught() { try { throw new IllegalStateException("x"); } catch (IllegalStateException e) { return 42; } }
    static int[] grid() { int[] g = new int[4]; Arrays.fill(g, 2); g[1] += 5; return g; }
    static String[] filled() { String[] s = new String[3]; Arrays.setAll(s, i -> "t" + i); return s; }
    static void endless() { while (true) { COUNTS.size(); } }
    void add(int n) { value += n; }
    static int object() { Mini m = new Mini(); Consumer<Integer> c = m::add; c.accept(4); c.accept(5); return m.value; }
    static String secret() { return System.getProperty("user.home"); }
}
