using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;
using Anthropic;
using Anthropic.Models.Messages;
using Anthropic.Services;

/// <summary>One of a world's great stories, as the web app found and told it.</summary>
internal sealed record Story(string Title, string Hook, Chapter[] Chapters, string Tale);

internal sealed record Chapter(string Title, string Text);

/// <summary>The same story in better words: a text for each chapter, and the tale told of it.</summary>
internal sealed class Retelling
{
    public string[] Chapters { get; set; } = [];
    public string Tale { get; set; } = "";
}

/// <summary>
/// Has Claude retell stories, for whoever runs the server with a key of their own (D-118). What comes back is told only if it keeps to the
/// facts, as far as code can see; each story is paid for once, and no more than <see cref="Daily"/> a day.
/// </summary>
/// <param name="ask">Asks Claude: the story goes in, its answer comes out, null if it gave none that is whole.</param>
/// <param name="folder">Where the answers are kept.</param>
internal sealed partial class Storyteller(Func<string, Task<Retelling?>> ask, string folder, ILogger log)
{
    public const int Daily = 200;
    private const string Model = "claude-sonnet-5-6";
    private const int Longest = 320;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    private static readonly string Prompt = new StreamReader(typeof(Storyteller).Assembly.GetManifestResourceStream("retell.md")!).ReadToEnd();
    private readonly Dictionary<string, Task<Retelling?>> _asked = [];
    private DateOnly _day;
    private int _spent;

    /// <summary>One that asks Claude itself, paid for with the key.</summary>
    public static Storyteller With(string key, ILogger log)
    {
        AnthropicClient client = new() { ApiKey = key, Timeout = TimeSpan.FromSeconds(30), MaxRetries = 1 };
        string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Chronicler", "retold");
        Ready(log, Model, folder);
        return new(async story =>
        {
            var answer = await client.Messages.Create<Retelling>(new MessageCreateParams
            {
                Model = Model,
                MaxTokens = 4000,
                System = Prompt,
                OutputConfig = new OutputConfig { Effort = Effort.Low },
                Messages = [new UserMessageParam { Content = story }],
            });
            Answered(log, answer.Usage.InputTokens, answer.Usage.OutputTokens, answer.StopReason?.Raw());
            return answer.StopReason == "end_turn" ? answer.Content.Select(block => block.Parsed()).OfType<Retelling>().LastOrDefault() : null;
        }, folder, log);
    }

    /// <summary>The story retold, or null to keep it as it is.</summary>
    public async Task<Retelling?> Retell(Story story)
    {
        string facts = JsonSerializer.Serialize(story, Json);
        if (facts.Length > 4000 || story.Chapters is not { Length: > 0 and <= 8 })
        {
            return null;
        }
        string key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(Model + Prompt + facts)));
        Task<Retelling?> told;
        lock (_asked)
        {
            if (!_asked.TryGetValue(key, out told!))
            {
                _asked[key] = told = Tell(story, facts, Path.Combine(folder, key + ".json"));
            }
        }
        try
        {
            return await told;
        }
        catch (Exception e) // whatever went wrong, the story stays as it was, and may be asked for again
        {
            NotRetold(e.Message);
            lock (_asked)
            {
                _asked.Remove(key);
            }
            return null;
        }
    }

    // A refused answer is kept as "null", so that it isn't paid for twice. Runs under the lock until it first waits, so the count holds.
    private async Task<Retelling?> Tell(Story story, string facts, string file)
    {
        if (File.Exists(file))
        {
            return JsonSerializer.Deserialize<Retelling>(await File.ReadAllTextAsync(file), Json);
        }
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        (_day, _spent) = (today, today == _day ? _spent + 1 : 1);
        if (_spent > Daily)
        {
            throw new InvalidOperationException($"{Daily} stories were told today");
        }
        Retelling? told = await ask(facts);
        string? wrong = told is null ? "no whole answer" : Wrong(story, told);
        if (wrong is not null)
        {
            NotRetold(wrong);
            told = null;
        }
        Directory.CreateDirectory(folder);
        await File.WriteAllTextAsync(file, JsonSerializer.Serialize(told, Json));
        return told;
    }

    /// <summary>
    /// What a retelling says that the story doesn't, or null if nothing is found. It can't tell who did what to whom.
    /// </summary>
    public static string? Wrong(Story story, Retelling told)
    {
        if (told.Chapters.Length != story.Chapters.Length)
        {
            return $"{told.Chapters.Length} chapters for {story.Chapters.Length}";
        }
        string whole = string.Join(' ', [story.Title, story.Hook, story.Tale, .. story.Chapters.Select(c => $"{c.Title}. {c.Text}")]);
        foreach ((string text, Chapter chapter) in told.Chapters.Append(told.Tale).Zip(story.Chapters.Append(new Chapter("", ""))))
        {
            bool tale = chapter.Text == "";
            if (string.IsNullOrWhiteSpace(text) || text.Length > Longest)
            {
                return $"a text of {text.Length} letters";
            }
            string known = $"{story.Hook} {chapter.Title} {chapter.Text}";
            if (Names().Matches(text).FirstOrDefault(name => !Known(name, text, whole)) is Match stranger)
            {
                return $"who or what is {stranger.Value}?";
            }
            if (!tale && Numbers().Matches(text).FirstOrDefault(number => !Has(known, number.Value)) is Match number)
            {
                return $"the number {number.Value}";
            }
            if (!tale && Magic().Match(text) is { Success: true } magic)
            {
                return $"magic: {magic.Value}";
            }
        }
        return told.Tale.StartsWith("They say", StringComparison.Ordinal) ? null : "a tale that isn't one";
    }

    private static bool Has(string text, string words) => Regex.IsMatch(text, $@"(?<![\p{{L}}\p{{N}}]){Regex.Escape(words)}(?![\p{{L}}\p{{N}}])", RegexOptions.IgnoreCase);

    // The first word of a sentence has a capital whatever it is: only what follows it must be a name of the story, unless nothing does.
    private static bool Known(Match match, string text, string whole)
    {
        string name = Regex.Replace(match.Value, "['’]s?$", "");
        bool first = match.Index == 0 || Regex.IsMatch(text[..match.Index], @"[.!?:]\W*$");
        int space = name.IndexOf(' ', StringComparison.Ordinal);
        return Has(whole, name) || (first && (space < 0 || Has(whole, name[(space + 1)..])));
    }

    [LoggerMessage(LogLevel.Information, "Stories are retold by {model}, and kept in {folder}")]
    private static partial void Ready(ILogger log, string model, string folder);

    [LoggerMessage(LogLevel.Warning, "A story stays as it was: {why}")]
    private partial void NotRetold(string why);

    [LoggerMessage(LogLevel.Information, "Claude: {sent} tokens in, {got} out, ended with {reason}")]
    private static partial void Answered(ILogger log, long sent, long got, string? reason);

    [GeneratedRegex(@"\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’-]*)*")]
    private static partial Regex Names();

    [GeneratedRegex(@"\d[\d,.]*\d|\d|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundreds?|thousands?|millions?|dozens?|half|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|quarter|twice|decades?|centur(?:y|ies)|generations?)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Numbers();

    [GeneratedRegex(@"\b(?:magic\w*|curse[sd]?|witch\w*|wizards?|sorcer\w*|spells?|dragons?|ghosts?|demons?|prophe[ct]\w*|enchant\w*|undead)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Magic();
}
