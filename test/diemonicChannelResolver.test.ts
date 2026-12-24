import { parseChannelInput } from "../src/diemonic/channelResolver";

const id = "UCBR8-60-B28hp2BmDPdntcQ";

describe("parseChannelInput", () => {
    it.each([
        [id, `/channel/${id}`],
        ["@YouTube", "/@YouTube"],
        [`https://www.youtube.com/channel/${id}/videos`, `/channel/${id}`],
        ["https://www.youtube.com/@YouTube/videos?x=1", "/@YouTube"],
        ["youtube.com/@YouTube", "/@YouTube"],
        ["https://m.youtube.com/user/jawed", "/user/jawed"],
        ["https://www.youtube.com/c/YouTubeCreators", "/c/YouTubeCreators"],
    ])("channel: %s", (input, path) => {
        expect(parseChannelInput(input)).toEqual({ type: "channel", path });
    });

    it.each([
        "https://www.youtube.com/watch?v=jNQXAC9IVRw&t=5",
        "https://youtu.be/jNQXAC9IVRw?si=abc",
        "https://www.youtube.com/shorts/jNQXAC9IVRw",
    ])("video: %s", (input) => {
        expect(parseChannelInput(input)).toEqual({ type: "video", videoID: "jNQXAC9IVRw" });
    });

    it("plain channel name", () => {
        expect(parseChannelInput("  Мой канал ")).toEqual({ type: "name", name: "Мой канал" });
    });

    it.each(["", "   ", "https://example.com/@abc", "https://www.youtube.com/", "https://youtu.be/", "https://notyoutube.com/@abc"])("invalid: %s", (input) => {
        expect(parseChannelInput(input)).toEqual({ type: "invalid" });
    });
});
