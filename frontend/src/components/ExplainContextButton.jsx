import { useContext } from "react";
import { ContextRecoveryContext } from "../contextRecovery";
import { ContextIcon } from "./Icons";

export default function ExplainContextButton({ post, reel }) {
  const open = useContext(ContextRecoveryContext);
  const target = reel
    ? { reelId: reel._id, previewURL: reel.videoURL, mediaType: "video", caption: reel.caption }
    : { postId: post._id, previewURL: post.imageURL, mediaType: post.mediaType, caption: post.caption };
  return (
    <button type="button" className={reel ? "reel-action-btn context-reel-action" : "context-post-action"}
      aria-label="Explain Context" title="Explain Context" onClick={() => open(target)}>
      <ContextIcon />
      <span>{reel ? <>Explain<br />Context</> : "Explain Context"}</span>
    </button>
  );
}
