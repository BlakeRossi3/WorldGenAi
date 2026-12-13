using System.Text;
using Chronicler.Core.Random;

namespace Chronicler.Peoples;

/// <summary>
/// A naming language after Martin O'Leary ("Generating naming languages", mewo2.com): a sound inventory and a syllable
/// shape chosen per language, a spelling for its sounds, and a pool of morphemes that names reuse, so names of one
/// language sound alike and differ from another's. Keyed morphemes give meaning: every name keyed "mountain" carries
/// that language's word for mountain.
/// </summary>
public sealed class NamingLanguage
{
    // Sound inventories, one character per sound (IPA where it matters; A E I O U are marked vowels).
    private static readonly string[] ConsonantSets = ["ptkmnls", "ptkbdgmnlrsʃzʒʧ", "ptkmnh", "hklmnpw", "tksʃdbqɣxmnlrwj", "tkdgmnsʃ", "ptkbdgmnszʒʧhjw"];
    private const string Vowels = "aeiouAEIOU";
    private static readonly string[] VowelSets = ["aeiou", "aiu", "aeiouAEI", "aeiouU", "aeiouAOU"];
    private static readonly string[] SibilantSets = ["s", "sʃ", "sʃf"];
    private static readonly string[] LiquidSets = ["rl", "r", "l", "wj", "rlwj"];
    private static readonly string[] FinalSets = ["mn", "sk", "mnŋ", "sʃzʒ"];

    // C consonant, V vowel, S sibilant, L liquid, F final; '?' makes the one before it optional.
    private static readonly string[] Shapes = ["CVC", "CVV?C", "CVVC?", "CVC?", "CV", "VC", "CVF", "C?VC", "CVF?", "CL?VC", "CL?VF", "S?CVC", "S?CVF", "S?CVC?", "C?VF", "C?VC?", "C?VF?", "C?L?VC", "CVL?C?", "C?VL?C", "C?VLC?"];

    private static readonly (char Sound, string[] Spellings)[] Orthography =
    [
        ('ʃ', ["sh", "sch"]), ('ʒ', ["zh", "j"]), ('ʧ', ["ch", "tch", "c"]), ('j', ["y"]),
        ('x', ["kh", "ch"]), ('ɣ', ["gh", "g"]), ('ŋ', ["ng", "n"]), ('q', ["q", "k"]),
        ('A', ["á", "ä", "â", "aa"]), ('E', ["é", "ë", "ê", "ee"]), ('I', ["í", "ï", "î", "ii"]), ('O', ["ó", "ö", "ô", "oo"]), ('U', ["ú", "ü", "û", "uu"]),
    ];

    // Names of well-known fictional places and houses that a syllable generator could stumble on (CLAUDE.md: worlds
    // are original). Lower case.
    private static readonly HashSet<string> Taken = ["westeros", "essos", "dorne", "braavos", "valyria", "stark", "arryn", "tully", "tyrell", "mordor", "gondor", "rohan", "arda", "moria", "erebor", "eriador", "numenor", "shire", "narnia", "hyrule", "tamriel", "skyrim", "azeroth", "faerun", "krynn", "eberron", "roshar", "pern", "dune", "arrakis", "kaladin", "melkor"];

    private readonly Pcg32 _rng;
    private readonly string _consonants, _vowels, _sibilants, _liquids, _finals, _shape;
    private readonly Dictionary<char, string> _spelling = [];
    private readonly int _minSyllables, _maxSyllables;
    private readonly List<string> _morphemes = [];
    private readonly Dictionary<string, string> _keyed = [];
    private readonly HashSet<string> _names = [];

    /// <summary>Invents a language from <paramref name="rng"/>, which it keeps drawing from for names.</summary>
    public NamingLanguage(Pcg32 rng)
    {
        ArgumentNullException.ThrowIfNull(rng);
        _rng = rng;
        _consonants = rng.Pick(ConsonantSets);
        _vowels = rng.Pick(VowelSets);
        _sibilants = rng.Pick(SibilantSets);
        _liquids = rng.Pick(LiquidSets);
        _finals = rng.Pick(FinalSets);
        _shape = rng.Pick(Shapes);
        foreach ((char sound, string[] spellings) in Orthography)
        {
            _spelling[sound] = rng.Pick(spellings);
        }
        _minSyllables = rng.NextInt(1, 3);
        _maxSyllables = rng.NextInt(_minSyllables + 1, 4);
    }

    /// <summary>
    /// A new name, capitalized, never one this language gave before or a well-known fictional name. With a
    /// <paramref name="key"/> it contains the language's morpheme for that meaning ("mountain", "fire").
    /// </summary>
    public string Name(string? key = null)
    {
        for (int attempt = 0; ; attempt++)
        {
            string sounds = Word(key), name = Spell(sounds);
            if (Allowed(sounds) && name.Length is >= 4 and <= 10 && !Taken.Contains(name) && _names.Add(name) || attempt == 999)
            {
                return char.ToUpperInvariant(name[0]) + name[1..];
            }
        }
    }

    private string Word(string? key)
    {
        int count = _rng.NextInt(_minSyllables, _maxSyllables + 1);
        int keyAt = key is null ? -1 : _rng.NextInt(count);
        var morphemes = new List<string>(count);
        for (int i = 0; i < count; i++)
        {
            string morpheme = Morpheme(i == keyAt ? key : null);
            if (!morphemes.Contains(morpheme))
            {
                morphemes.Add(morpheme); // "Punpun" reads as a stutter, not a name
            }
        }
        return string.Concat(morphemes);
    }

    // Keyed morphemes are fixed per language; others are new, or (more often as the pool grows) reused.
    private string Morpheme(string? key)
    {
        if (key is not null && _keyed.TryGetValue(key, out string? known))
        {
            return known;
        }
        if (key is null && _morphemes.Count > 0 && _rng.NextInt(30 + _morphemes.Count) < _morphemes.Count)
        {
            return _rng.Pick(_morphemes);
        }
        // A small inventory can run out of new syllables; then an old one has to do.
        string morpheme = Syllable();
        for (int i = 0; i < 50 && _morphemes.Contains(morpheme); i++)
        {
            morpheme = Syllable();
        }
        _morphemes.Add(morpheme);
        if (key is not null)
        {
            _keyed[key] = morpheme;
        }
        return morpheme;
    }

    private string Syllable()
    {
        var syllable = new StringBuilder();
        while (true)
        {
            syllable.Clear();
            for (int i = 0; i < _shape.Length; i++)
            {
                if (_shape[i] == '?' || (i + 1 < _shape.Length && _shape[i + 1] == '?' && _rng.Chance(0.5)))
                {
                    continue;
                }
                string sounds = _shape[i] switch
                {
                    'C' => _consonants,
                    'V' => _vowels,
                    'S' => _sibilants,
                    'L' => _liquids,
                    _ => _finals,
                };
                syllable.Append(sounds[_rng.NextInt(sounds.Length)]);
            }
            if (Allowed(syllable.ToString()))
            {
                return syllable.ToString();
            }
        }
    }

    // O'Leary's restrictions (no doubled sound, no two sibilants or two liquids in a row), and a few more so names
    // read aloud: a sibilant only before a voiceless stop, nasal or liquid (f only before a liquid); no nasal before a liquid; at most two
    // consonants in a row.
    private static bool Allowed(string sounds)
    {
        for (int i = 1; i < sounds.Length; i++)
        {
            (char a, char b) = (sounds[i - 1], sounds[i]);
            bool cluster = !Vowels.Contains(a) && !Vowels.Contains(b);
            if (a == b || ("sʃf".Contains(a) && "sʃ".Contains(b)) || ("rl".Contains(a) && "rl".Contains(b))
                || ("sʃf".Contains(a) && "bdgzʒʧxqɣfh".Contains(b)) || ("mnŋh".Contains(a) && "rlwj".Contains(b)) || (a == 'f' && cluster && !"lr".Contains(b))
                || (cluster && i > 1 && !Vowels.Contains(sounds[i - 2])))
            {
                return false;
            }
        }
        return true;
    }

    private string Spell(string sounds)
    {
        var spelled = new StringBuilder();
        foreach (char sound in sounds)
        {
            spelled.Append(_spelling.TryGetValue(sound, out string? letters) ? letters : sound.ToString());
        }
        return spelled.ToString();
    }
}
