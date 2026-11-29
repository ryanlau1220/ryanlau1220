import { renderMarkdown } from "@a2ui/markdown-it";
import { A2uiSurface, MarkdownContext } from "@a2ui/react";
import { MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import type { A2uiAction, A2uiMessage } from "./a2ui";

// The official renderer sanitizes HTML. Keep links and images out of model text:
// visitors should follow the separately verified evidence links instead.
async function safeMarkdown(markdown: string) {
  const template = document.createElement("template");
  template.innerHTML = await renderMarkdown(markdown);
  for (const link of template.content.querySelectorAll("a")) link.replaceWith(...link.childNodes);
  for (const image of template.content.querySelectorAll("img")) image.remove();
  return template.innerHTML;
}

export function A2uiAnswer({
  messages,
  onQuestion,
}: {
  messages: A2uiMessage[];
  onQuestion: (action: A2uiAction) => void;
}) {
  const handler = useRef(onQuestion);
  handler.current = onQuestion;
  const [processor] = useState(() => {
    const instance = new MessageProcessor([basicCatalog], (action) => {
      if (action.name === "ask" && typeof action.context.question === "string")
        handler.current({
          version: "1.0",
          action: {
            name: "ask",
            surfaceId: "answer",
            sourceComponentId: action.sourceComponentId,
            timestamp: action.timestamp,
            context: { question: action.context.question },
          },
        });
    });
    instance.processMessages(messages);
    return instance;
  });
  useEffect(() => () => processor.dispose(), [processor]);
  const surface = processor.model.surfacesMap.get("answer");
  return surface ? (
    <div className="a2ui-answer">
      <MarkdownContext.Provider value={safeMarkdown}>
        <A2uiSurface
          surface={surface as unknown as ComponentProps<typeof A2uiSurface>["surface"]}
        />
      </MarkdownContext.Provider>
    </div>
  ) : null;
}
