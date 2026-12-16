/**
 * Public API for `entities/post`.
 *
 * Outside code must import from here only — no deep imports.
 * All likes must go through `likePost`.
 * Does not export: raw schema, `__fixtures__`.
 */

export type {
  Post,
  PostAuthor,
  PostId,
  PostMedia,
  PostMediaKind,
  PostVisibilityScope,
} from "./model";
export type {
  ImageDisplayUrl,
  MediaStatus,
  MediaVisibility,
  VideoDisplayUrl,
} from "./video";
export {
  createContentPostRemote,
  createPostRemote,
  deletePostRemote,
  fetchPost,
  fetchUserPostsRemote,
  likePostRemote,
  updatePostRemote,
  type CreatePostIdOptions,
  type FetchOptions as PostFetchOptions,
  type UserPostsPage as UserPostsRemotePage,
} from "./api";
// Parses wire posts + composer/edit input + rich text; raw zod schemas stay private.
export {
  parseCreateContentPostRequest,
  parseCreatePostInput,
  parsePost,
  parsePostAuthor,
  parseUpdatePostInput,
  type CreateContentPostRequest,
  type CreatePostInput,
  type UpdatePostInput,
} from "./schema";
export { parseRichText, type RichSegment } from "./rich-text";
export {
  addCreatedPost,
  deletePost,
  getPostData,
  hydratePost,
  isVideoUrlExpired,
  likePost,
  patchPost,
  refreshPostVideo,
  removePostEverywhere,
  setPost,
  updatePost,
  type DeletePostOptions,
  type LikePostOptions,
  type LikeRemoteFn,
  type UpdatePostOptions,
} from "./cache";
export {
  useCreatePost,
  useDeletePost,
  useLikePost,
  usePost,
  usePostAuthor,
  useUpdatePost,
  useUserPosts,
  useViewerId,
  type QueryFetchOptions as UsePostOptions,
  type UserPostsPage,
} from "./queries";
export { MediaGrid, type MediaGridProps } from "./ui/media-grid";
export { PostActions, type PostActionsProps } from "./ui/post-actions";
export { PostBody, type PostBodyProps } from "./ui/post-body";
export { PostCard, type PostCardProps } from "./ui/post-card";
export {
  PostOptionsSheet,
  type PostOptionsSheetHandle,
  type PostOptionsSheetProps,
} from "./ui/post-options-sheet";
export { PostOwnerMenu, type PostOwnerMenuProps } from "./ui/post-owner-menu";
export { PostShareButton, type PostShareButtonProps, type ShareFn } from "./ui/post-share-button";
export { PostVideo, type PostVideoProps } from "./ui/post-video";
