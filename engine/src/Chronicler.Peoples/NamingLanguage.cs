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
    // Sound inventories, one character per sound (IPA where it matters; A E I O U are marked vowels). Sounds listed twice
    // are heard twice as often: nasals, liquids and open vowels carry most place names.
    private static readonly string[] ConsonantSets = ["ptkbdgmnnllrrsv", "tkdbmmnnllrrsθ", "ptkmnnllrrsʃ", "kgdbmnnlrrvvz", "tkdmmnnllrshw", "bdgmnnlrrsfʃ", "ptkdmnnllrrsʧ", "dkmnnllrrvjθ", "kxdmnnlrrsʃz", "tdgkmnnlrrsfb"];
    private const string Vowels = "aeiouAEIOU";
    private static readonly string[] VowelSets = ["aaeeiou", "aaiiu", "aeiou", "aaeeio", "aaeoou", "aaeeiouA", "aeeiouE", "aaiiuuU", "aeiooO", "aaeiiI"];
    private static readonly string[] FinalSets = ["nrl", "nnrs", "nlrm", "rnθ", "lns", "nrk", "rnd", "nrst"];

    // C consonant, V vowel, L liquid, F final; '?' makes the one before it optional.
    private static readonly string[] Shapes = ["CVF?", "CVF", "C?VF", "CL?VF?", "C?VF?", "CVF?", "CL?VF"];

    private static readonly (char Sound, string[] Spellings)[] Orthography =
    [
        ('ʃ', ["sh"]), ('ʧ', ["ch"]), ('θ', ["th"]), ('x', ["kh"]), ('j', ["y"]), ('k', ["k", "c", "k"]),
        ('A', ["á", "â", "ae"]), ('E', ["é", "ê", "ei"]), ('I', ["í", "ie"]), ('O', ["ó", "ô", "oa"]), ('U', ["ú", "û", "ou"]),
    ];

    // Names of well-known fictional places and houses that a syllable generator could stumble on (CLAUDE.md: worlds
    // are original). Lower case.
    private static readonly HashSet<string> Taken = ["westeros", "essos", "dorne", "braavos", "valyria", "stark", "arryn", "tully", "tyrell", "martell", "lannister", "pentos", "meereen", "lorath", "norvos", "volantis", "tyrosh", "yunkai", "astapor",
        "mordor", "gondor", "rohan", "arda", "arnor", "moria", "erebor", "eriador", "numenor", "lorien", "beleriand", "doriath", "gondolin", "valinor", "sauron", "melkor", "shire", "narnia", "hyrule", "tamriel", "skyrim", "morrowind", "cyrodiil",
        "azeroth", "kalimdor", "lordaeron", "draenor", "faerun", "toril", "krynn", "eberron", "golarion", "roshar", "scadrial", "elantris", "kaladin", "pern", "dune", "arrakis", "caladan", "thedas", "ferelden", "orlais", "tevinter", "rivain", "andor", "illian", "ravka", "novigrad", "temeria", "redania", "cintra", "nilfgaard"];

    // Real countries, cities, rivers and mountains that everyone knows.
    private static readonly HashSet<string> Real = ["rome", "roma", "paris", "london", "berlin", "madrid", "milan", "turin", "genoa", "siena", "pisa", "naples", "vienna", "prague", "dresden", "bonn", "bern", "basel", "geneva", "lyon", "nantes", "lille", "tours", "ghent", "delft", "oslo", "bergen", "malmo", "riga", "kiev", "minsk", "sofia", "athens", "sparta", "corinth", "troy", "malta", "crete",
        "corfu", "samos", "delos", "cairo", "luxor", "tunis", "dakar", "accra", "lagos", "nairobi", "mecca", "medina", "petra", "tyre", "sidon", "basra", "delhi", "agra", "lima", "quito", "miami", "dallas", "denver", "seoul", "busan", "tokyo", "osaka", "kyoto", "nara", "hanoi", "manila", "sumer", "akkad", "assur", "babylon", "susa",
        "iran", "iraq", "oman", "yemen", "syria", "sudan", "mali", "niger", "chad", "kenya", "ghana", "togo", "benin", "gabon", "angola", "india", "nepal", "tibet", "china", "japan", "korea", "laos", "burma", "peru", "chile", "cuba", "haiti", "spain", "france", "italy", "greece", "norway", "sweden", "russia", "poland", "serbia", "samoa", "tonga", "fiji",
        "nile", "tiber", "rhine", "rhone", "loire", "seine", "elbe", "oder", "volga", "danube", "ganges", "indus", "tigris", "jordan", "thames", "severn", "sinai", "etna", "athos", "ararat", "andes", "alps", "asia", "texas", "maine", "nevada", "dover", "kent", "devon", "essex", "wales", "leon", "murcia", "toledo", "malaga", "roman", "norman", "saxon", "slav", "israel", "judea", "sahara"];

    // What no place should be called: plain English words, and what stands below as any part of a name.
    private static readonly HashSet<string> Plain = ["this", "thin", "than", "then", "them", "they", "that", "there", "these", "those", "limo", "door", "none", "some", "come", "more", "less", "same", "name", "time", "like", "love", "hair", "tire", "tired", "over", "even", "ever", "never", "dead", "diet", "liar", "moron", "loser", "potato", "tomato", "video", "radio", "piano", "taxi", "pizza"];
    private static readonly string[] Unfit = ["kike", "shit", "anus", "anal", "rape", "nazi", "penis", "semen", "slut", "turd", "arse", "dildo", "negro", "nigr", "dumbo", "server", "homo", "porn", "tits", "fart", "cunt", "bastard"];

    private readonly Pcg32 _rng;
    private readonly string _consonants, _vowels, _finals, _shape;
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
    /// A new name, capitalized, never one this language gave before or a well-known real or fictional one. With a
    /// <paramref name="key"/> it contains the language's morpheme for that meaning ("mountain", "fire").
    /// </summary>
    public string Name(string? key = null)
    {
        for (int attempt = 0; ; attempt++)
        {
            string sounds = Word(key), name = Spell(sounds);
            if (Allowed(sounds) && name.Length is >= 4 and <= 9 && !Taken.Contains(name) && !Real.Contains(name) && !Plain.Contains(name) && !Unfit.Any(name.Contains) && _names.Add(name) || attempt == 999)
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
                    'L' => "rl",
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

    // What a mouth takes easily, so names read aloud: at most two consonants in a row, and of those only a few before a liquid
    // that opens a syllable, or one that closes a syllable before one it runs into; two vowels in a row only where they glide,
    // and at most one such pair and one marked vowel in a name, and no consonant more than twice.
    private static bool Allowed(string sounds)
    {
        int glides = 0;
        for (int i = 1; i < sounds.Length; i++)
        {
            (char a, char b) = (sounds[i - 1], sounds[i]);
            (bool openA, bool openB) = (Vowels.Contains(a), Vowels.Contains(b));
            glides += openA && openB ? 1 : 0;
            bool easy = (openA, openB) switch
            {
                (true, true) => glides == 1 && (a, b) is ('a', 'i' or 'e' or 'u') or ('e', 'i' or 'a' or 'o') or ('i', 'a' or 'o' or 'e') or ('u', 'a'),
                (false, false) => a != b && (i == 1 || Vowels.Contains(sounds[i - 2])) && (i > 1 ? Runs(a, b) : b is 'r' ? "ptkbdgfθ".Contains(a) : b is 'l' && "pkbgf".Contains(a)),
                _ => true,
            };
            if (!easy)
            {
                return false;
            }
        }
        return sounds.Count(char.IsUpper) <= 1 && sounds.All(c => Vowels.Contains(c) || sounds.Count(other => other == c) <= 2) && (sounds.Length < 2 || Vowels.Contains(sounds[^1]) || Vowels.Contains(sounds[^2]));

        static bool Runs(char a, char b) => a switch
        {
            'r' => !"lhj".Contains(b),
            'l' => !"rhjnʃʧ".Contains(b),
            'n' => "dtkgsvzθʃʧ".Contains(b),
            'm' => "bpr".Contains(b),
            's' => "tkpml".Contains(b),
            _ => b is 'r' ? "ptkbdgfθv".Contains(a) : b is 'l' && "pkbgf".Contains(a),
        };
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
