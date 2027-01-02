using System.Collections.Concurrent;

namespace Chronicler.Worldgen;

// What `make` gives for each key, worked out once and kept until there are `most` of them.
internal sealed class Kept<TKey, T>(int most, Func<TKey, T> make)
    where TKey : notnull
{
    private readonly ConcurrentDictionary<TKey, Lazy<T>> _kept = new();

    public T this[TKey key]
    {
        get
        {
            if (!_kept.TryGetValue(key, out Lazy<T>? value))
            {
                if (_kept.Count >= most) // counting takes long, so only now
                {
                    _kept.Clear();
                }
                value = _kept.GetOrAdd(key, at => new Lazy<T>(() => make(at)));
            }
            return value.Value;
        }
    }
}
