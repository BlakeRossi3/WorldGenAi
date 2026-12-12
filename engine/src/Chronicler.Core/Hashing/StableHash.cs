using System.Text;

namespace Chronicler.Core.Hashing;

/// <summary>
/// Hash functions whose output is fixed forever, on every platform and .NET version.
/// </summary>
/// <remarks>
/// <c>string.GetHashCode()</c> and <c>System.HashCode</c> are randomized per process,
/// so they must never influence generation. Everything here is plain integer arithmetic
/// that can be reimplemented byte-for-byte in another language (e.g. TypeScript).
/// </remarks>
public static class StableHash
{
    private const ulong FnvOffsetBasis = 0xcbf29ce484222325UL;
    private const ulong FnvPrime = 0x100000001b3UL;
    private const ulong GoldenGamma = 0x9E3779B97F4A7C15UL;

    /// <summary>64-bit FNV-1a over the UTF-8 bytes of <paramref name="text"/>.</summary>
    public static ulong Fnv1a64(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        Span<byte> buffer = text.Length <= 128 ? stackalloc byte[Encoding.UTF8.GetMaxByteCount(text.Length)] : new byte[Encoding.UTF8.GetMaxByteCount(text.Length)];
        int length = Encoding.UTF8.GetBytes(text, buffer);
        return Fnv1a64(buffer[..length]);
    }

    /// <summary>64-bit FNV-1a over raw bytes.</summary>
    public static ulong Fnv1a64(ReadOnlySpan<byte> bytes)
    {
        ulong hash = FnvOffsetBasis;
        foreach (byte b in bytes)
        {
            hash ^= b;
            hash = unchecked(hash * FnvPrime);
        }
        return hash;
    }

    /// <summary>
    /// Bijective 64-bit avalanche mix (the SplitMix64 finalizer). Every input bit affects every output bit.
    /// </summary>
    public static ulong Mix64(ulong value)
    {
        unchecked
        {
            value = (value ^ (value >> 30)) * 0xBF58476D1CE4E5B9UL;
            value = (value ^ (value >> 27)) * 0x94D049BB133111EBUL;
            return value ^ (value >> 31);
        }
    }

    /// <summary>Order-dependent combination of two hashes: <c>Combine(a, b) != Combine(b, a)</c> in general.</summary>
    public static ulong Combine(ulong a, ulong b) => Mix64(a ^ Mix64(unchecked(b + GoldenGamma)));

    /// <summary>Combines a hash with the stable hash of a name.</summary>
    public static ulong Combine(ulong a, string name) => Combine(a, Fnv1a64(name));
}
