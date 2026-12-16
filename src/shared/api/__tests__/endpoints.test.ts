/**
 * Tests for `shared/api/endpoints`. Pure path builders + URL derivation.
 */

import { absoluteUrl, apiBaseUrl, endpoints, realtimeUrl, wsBaseUrl } from "../endpoints";

describe("endpoints", () => {
  it("builds entity paths with encoding", () => {
    expect(endpoints.post("abc")).toBe("/posts/abc");
    expect(endpoints.user("u 1")).toBe("/users/u%201");
    expect(endpoints.userByHandle("Huy Thang")).toBe("/users/handle/Huy%20Thang");
    expect(endpoints.followers("u1")).toBe("/users/u1/followers");
    expect(endpoints.likePost("p1")).toBe("/posts/p1/like");
    expect(endpoints.conversation("c1")).toBe("/conversations/c1");
  });

  it("builds cursor pages only when a cursor exists", () => {
    expect(endpoints.homeFeed()).toBe("/api/feed/home-main");
    expect(endpoints.homeFeed(null)).toBe("/api/feed/home-main");
    expect(endpoints.homeFeed("a/b")).toBe("/api/feed/home-main?cursor=a%2Fb");
    expect(endpoints.notifications()).toBe("/notifications");
    expect(endpoints.notifications("n2")).toBe("/notifications?cursor=n2");
    expect(endpoints.conversationMessages("c1")).toBe("/conversations/c1/messages");
  });

  it("builds the notification mark-read path with encoding", () => {
    expect(endpoints.markNotificationRead("n-1")).toBe("/notifications/n-1/read");
    expect(endpoints.markNotificationRead("n 2")).toBe("/notifications/n%202/read");
  });

  it("builds backend content/media paths", () => {
    expect(endpoints.createContentPost()).toBe("/api/content/posts");
    expect(endpoints.contentPost("p 1")).toBe("/api/content/posts/p%201");
    expect(endpoints.mediaVideoInit()).toBe("/api/media/videos/init");
    expect(endpoints.mediaVideoNotifyUploaded("m1")).toBe(
      "/api/media/videos/m1/notify-uploaded",
    );
    expect(endpoints.mediaImagePresign()).toBe("/api/media/images/presign");
    expect(endpoints.media("m1")).toBe("/api/media/m1");
    expect(endpoints.mediaConfirm("m1")).toBe("/api/media/m1/confirm");
  });

  it("builds moderation paths with encoding", () => {
    expect(endpoints.reports()).toBe("/reports");
    expect(endpoints.userRelationship("u 1")).toBe("/users/u%201/relationship");
    expect(endpoints.blockUser("u1")).toBe("/users/u1/block");
    expect(endpoints.unblockUser("u1")).toBe("/users/u1/unblock");
    expect(endpoints.muteUser("u1")).toBe("/users/u1/mute");
    expect(endpoints.unmuteUser("u1")).toBe("/users/u1/unmute");
  });

  it("builds follow paths with encoding and optional cursors", () => {
    expect(endpoints.followUser("u1")).toBe("/users/u1/follow");
    expect(endpoints.unfollowUser("u 1")).toBe("/users/u%201/unfollow");
    expect(endpoints.userFollowers("u1")).toBe("/users/u1/followers");
    expect(endpoints.userFollowers("u1", "10")).toBe("/users/u1/followers?cursor=10");
    expect(endpoints.userFollowing("u1")).toBe("/users/u1/following");
    expect(endpoints.userFollowing("u1", null)).toBe("/users/u1/following");
    expect(endpoints.followRequests()).toBe("/follow-requests");
    expect(endpoints.followRequests("10")).toBe("/follow-requests?cursor=10");
    expect(endpoints.approveFollowRequest("u 1")).toBe("/follow-requests/u%201/approve");
    expect(endpoints.rejectFollowRequest("u1")).toBe("/follow-requests/u1/reject");
  });

  it("joins absolute URLs without double slashes", () => {
    expect(absoluteUrl("/posts/1")).toBe(`${apiBaseUrl}/posts/1`);
    expect(absoluteUrl("posts/1")).toBe(`${apiBaseUrl}/posts/1`);
  });

  it("derives ws(s) from the API base when no override is set", () => {
    // Jest runs without EXPO_PUBLIC_* — apiUrl falls back to localhost:8080.
    expect(apiBaseUrl).toBe("http://localhost:8080");
    expect(wsBaseUrl()).toBe("ws://localhost:8080");
    expect(realtimeUrl()).toBe("ws://localhost:8080/realtime");
    expect(realtimeUrl("v1/socket")).toBe("ws://localhost:8080/v1/socket");
  });
});
