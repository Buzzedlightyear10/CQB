using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

/// <summary>Small JSON reader/writer: objects become Dictionary&lt;string, object&gt;, arrays List&lt;object&gt;,
/// numbers double, plus string, bool and null.</summary>
public static class CQBJson
{
    public static object Parse(string s) { int i = 0; var v = Val(s, ref i); return v; }

    static void Ws(string s, ref int i) { while (i < s.Length && char.IsWhiteSpace(s[i])) i++; }

    static object Val(string s, ref int i)
    {
        Ws(s, ref i);
        char c = s[i];
        if (c == '{')
        {
            var d = new Dictionary<string, object>(); i++; Ws(s, ref i);
            if (s[i] == '}') { i++; return d; }
            while (true)
            {
                Ws(s, ref i); string k = Str(s, ref i); Ws(s, ref i); i++; // ':'
                d[k] = Val(s, ref i); Ws(s, ref i);
                if (s[i] == ',') { i++; continue; }
                i++; return d; // '}'
            }
        }
        if (c == '[')
        {
            var l = new List<object>(); i++; Ws(s, ref i);
            if (s[i] == ']') { i++; return l; }
            while (true)
            {
                l.Add(Val(s, ref i)); Ws(s, ref i);
                if (s[i] == ',') { i++; continue; }
                i++; return l;
            }
        }
        if (c == '"') return Str(s, ref i);
        if (s.Length - i >= 4 && string.CompareOrdinal(s, i, "true", 0, 4) == 0) { i += 4; return true; }
        if (s.Length - i >= 5 && string.CompareOrdinal(s, i, "false", 0, 5) == 0) { i += 5; return false; }
        if (s.Length - i >= 4 && string.CompareOrdinal(s, i, "null", 0, 4) == 0) { i += 4; return null; }
        int st = i;
        while (i < s.Length && "+-0123456789.eE".IndexOf(s[i]) >= 0) i++;
        return double.Parse(s.Substring(st, i - st), CultureInfo.InvariantCulture);
    }

    static string Str(string s, ref int i)
    {
        var sb = new StringBuilder(); i++;
        while (s[i] != '"')
        {
            if (s[i] == '\\')
            {
                i++; char e = s[i];
                switch (e)
                {
                    case 'n': sb.Append('\n'); break;
                    case 't': sb.Append('\t'); break;
                    case 'r': sb.Append('\r'); break;
                    case 'b': sb.Append('\b'); break;
                    case 'f': sb.Append('\f'); break;
                    case 'u': sb.Append((char)Convert.ToInt32(s.Substring(i + 1, 4), 16)); i += 4; break;
                    default: sb.Append(e); break;
                }
                i++;
            }
            else sb.Append(s[i++]);
        }
        i++; return sb.ToString();
    }

    public static string Write(object v) { var sb = new StringBuilder(); W(sb, v); return sb.ToString(); }

    static void W(StringBuilder sb, object v)
    {
        switch (v)
        {
            case null: sb.Append("null"); break;
            case bool b: sb.Append(b ? "true" : "false"); break;
            case string s:
                sb.Append('"');
                foreach (char c in s)
                {
                    if (c == '"' || c == '\\') sb.Append('\\').Append(c);
                    else if (c < 32) sb.Append("\\u").Append(((int)c).ToString("x4"));
                    else sb.Append(c);
                }
                sb.Append('"'); break;
            case double d: sb.Append(d.ToString("R", CultureInfo.InvariantCulture)); break;
            case float f: sb.Append(f.ToString("R", CultureInfo.InvariantCulture)); break;
            case int n: sb.Append(n); break;
            case IDictionary<string, object> o:
                sb.Append('{'); bool first = true;
                foreach (var kv in o) { if (!first) sb.Append(','); first = false; W(sb, kv.Key); sb.Append(':'); W(sb, kv.Value); }
                sb.Append('}'); break;
            case IList<object> l:
                sb.Append('['); for (int k = 0; k < l.Count; k++) { if (k > 0) sb.Append(','); W(sb, l[k]); } sb.Append(']'); break;
            default: sb.Append(Convert.ToString(v, CultureInfo.InvariantCulture)); break;
        }
    }

    // ---- helpers for loosely typed access
    public static object Get(this Dictionary<string, object> d, string k) => d != null && d.TryGetValue(k, out var v) ? v : null;
    public static float F(object v, float def = 0f) => v is double d ? (float)d : v is float f ? f : v is int n ? n : v is bool b ? (b ? 1 : 0) : def;
    public static bool Truthy(object v) => v switch { null => false, bool b => b, double d => d != 0, string s => s.Length > 0, _ => true };
    public static string S(object v) => v == null ? null : v is string s ? s : v is double d ? d.ToString(CultureInfo.InvariantCulture) : v.ToString();
    public static List<object> L(object v) => v as List<object> ?? new List<object>();
    public static Dictionary<string, object> O(object v) => v as Dictionary<string, object>;
    public static float At(List<object> l, int i, float def = 0f) => l != null && i < l.Count && l[i] != null ? F(l[i], def) : def;
    public static object AtO(List<object> l, int i) => l != null && i < l.Count ? l[i] : null;
}
