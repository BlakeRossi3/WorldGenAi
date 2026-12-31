using System.Text.Json;
using Xunit;

namespace Chronicler.Export.Tests;

public sealed class PackedTests
{
    /// <summary>packed.spec.ts reads the same file back to the same document.</summary>
    [Fact]
    public void PacksAsTheWebAppReadsIt()
    {
        using JsonDocument document = JsonDocument.Parse("""
            {"name":"Ora","kings":[{"name":"Ana","from":150.5,"kids":[3,1]},{"name":"Bo","from":149.25,"kids":[]}],"corners":[0,1,2,0,3,1,4],"far":[70000,-70000],"none":[],"odd":[true,null]}
            """);
        Assert.Equal("SAEAAHsibyI6eyJuYW1lIjp7ImoiOlsiT3JhIl19LCJraW5ncyI6eyJhIjpbeyJuIjpbMCwwLDFdfSx7Im8iOnsibmFtZSI6eyJqIjpbIkFuYSIsIkJvIl19LCJmcm9tIjp7Im4iOlsyLDEsMl19LCJraWRzIjp7ImEiOlt7Im4iOlswLDAsMV19LHsibiI6WzAsMCwxXX1dfX19XX0sImNvcm5lcnMiOnsiYSI6W3sibiI6WzAsMCwxXX0seyJuIjpbMCw0LDFdfV19LCJmYXIiOnsiYSI6W3sibiI6WzAsMCwxXX0seyJuIjpbMCwwLDNdfV19LCJub25lIjp7ImEiOlt7Im4iOlswLDAsMV19LHsiaiI6W119XX0sIm9kZCI6eyJhIjpbeyJuIjpbMCwwLDFdfSx7ImoiOlt0cnVlLG51bGxdfV19fX0ElPl1AAQABgIOAAAABQAFAATg3yIiAgIABA==", Convert.ToBase64String(Packed.ToBytes(document.RootElement)));
    }
}
