import { useEffect } from "react";

/** The name of the page in the browser tab and, with a description, in the search engine. */
export const usePageTitle = (title: string, description?: string) => {
  useEffect(() => {
    document.title = title;
    if (description) document.querySelector("meta[name=description]")?.setAttribute("content", description);
  }, [title, description]);
};
