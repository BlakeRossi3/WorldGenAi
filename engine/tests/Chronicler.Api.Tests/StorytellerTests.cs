using System.Diagnostics;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;

namespace Chronicler.Api.Tests;

/// <summary>Nothing here asks Claude: the tests answer in its place.</summary>
public sealed class StorytellerTests : IDisposable
{
    // Fifteen stories as the web app told them, of worlds 42, 7, 1, 5 and 21.
    private static readonly Story[] Stories = JsonSerializer.Deserialize<Story[]>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures/stories.json")), JsonSerializerOptions.Web)!;
    private readonly string _folder = Directory.CreateTempSubdirectory().FullName;

    public void Dispose() => Directory.Delete(_folder, true);

    private static Retelling Same(Story story) => new() { Chapters = [.. story.Chapters.Select(c => c.Text)], Tale = story.Tale };

    private Storyteller With(Func<string, Task<Retelling?>> ask) => new(ask, _folder, NullLogger.Instance);

    // The betrayal of Vurúkus with other words for its second chapter.
    private static string? Wrong(string text)
    {
        Retelling told = Same(Stories[0]);
        told.Chapters[1] = text;
        return Storyteller.Wrong(Stories[0], told);
    }

    [Fact]
    public void Every_story_passes_as_it_is() => Assert.All(Stories, story => Assert.Null(Storyteller.Wrong(story, Same(story))));

    [Theory]
    [InlineData("Then Mole breaks its word. Lasormu II marches for the woods of Vurúkus, and near Dirpadath 2,640 people die in one battle.")]
    [InlineData("Lunvirú's child is still at Mole's court when Lasormu II attacks. After 33 years Vurúkus is conquered.")] // names of other chapters
    public void Other_words_for_the_same_facts_pass(string text) => Assert.Null(Wrong(text));

    [Theory]
    [InlineData("Lasormu II attacks, and Sir Aldric rides out to meet him.", "Sir Aldric")]
    [InlineData("Lasormu III of Mole attacks Vurúkus.", "Lasormu III")]
    [InlineData("In the worst battle 2,650 people die.", "2,650")]
    [InlineData("In the worst battle half of the army dies.", "half")]
    [InlineData("Vurúkus had lasted 88 years.", "88")] // true, but of another chapter
    [InlineData("A curse lies on the war from its first day.", "curse")]
    [InlineData(" ", "letters")]
    public void What_the_story_does_not_say_is_found(string text, string found) => Assert.Contains(found, Wrong(text), StringComparison.Ordinal);

    [Fact]
    public void A_missing_chapter_an_endless_one_and_a_tale_that_is_not_one_are_found()
    {
        Retelling told = Same(Stories[0]);
        Assert.NotNull(Storyteller.Wrong(Stories[0], new() { Chapters = told.Chapters[1..], Tale = told.Tale }));
        Assert.NotNull(Storyteller.Wrong(Stories[0], new() { Chapters = told.Chapters, Tale = "Once upon a time." }));
        Assert.NotNull(Wrong(string.Concat(Enumerable.Repeat("The war goes on. ", 20))));
    }

    [Fact]
    public async Task A_story_is_paid_for_once_also_by_two_at_the_same_time_and_after_a_restart()
    {
        int asked = 0;
        TaskCompletionSource<Retelling?> answer = new();
        Storyteller teller = With(_ => { asked++; return answer.Task; });
        Task<Retelling?>[] both = [teller.Retell(Stories[0]), teller.Retell(Stories[0])];
        answer.SetResult(Same(Stories[0]));
        Assert.All(await Task.WhenAll(both), Assert.NotNull);
        Assert.Equal(Stories[0].Tale, (await With(_ => throw new InvalidOperationException()).Retell(Stories[0]))!.Tale);
        Assert.Equal(1, asked);
    }

    [Fact]
    public async Task A_refused_answer_is_not_asked_for_again_but_an_error_is()
    {
        int asked = 0;
        Storyteller teller = With(facts => ++asked == 1 ? throw new HttpRequestException() : Task.FromResult<Retelling?>(new() { Chapters = ["Too few."] }));
        for (int i = 0; i < 3; i++)
        {
            Assert.Null(await teller.Retell(Stories[0]));
        }
        Assert.Equal(2, asked);
    }

    [Fact]
    public async Task There_is_an_end_to_the_stories_of_a_day()
    {
        int asked = 0;
        Storyteller teller = With(_ => { asked++; return Task.FromResult<Retelling?>(Same(Stories[0])); });
        for (int i = 0; i <= Storyteller.Daily; i++)
        {
            Assert.Equal(i < Storyteller.Daily, await teller.Retell(Stories[0] with { Title = $"The betrayal, {i}" }) is not null);
        }
        Assert.Equal(Storyteller.Daily, asked);
    }

    [Fact]
    public async Task What_is_no_story_of_ours_is_not_sent()
    {
        Storyteller teller = With(_ => throw new UnreachableException());
        Assert.Null(await teller.Retell(Stories[0] with { Hook = new string('a', 5000) }));
        Assert.Null(await teller.Retell(Stories[0] with { Chapters = [] }));
        Assert.Null(await teller.Retell(new Story(null!, null!, null!, null!))); // what "{}" is read as
    }
}
