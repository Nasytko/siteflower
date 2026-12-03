import { categoryPublicHref, type CatalogCategoryTreeNodeDto } from '@bouquet-one/contracts';

export function categoryNavHref(slug: string): string {
  return categoryPublicHref(slug);
}

export function findCategoryInTree(
  slug: string,
  nodes: CatalogCategoryTreeNodeDto[],
): { node: CatalogCategoryTreeNodeDto; ancestors: CatalogCategoryTreeNodeDto[] } | null {
  function walk(
    list: CatalogCategoryTreeNodeDto[],
    ancestors: CatalogCategoryTreeNodeDto[],
  ): ReturnType<typeof findCategoryInTree> {
    for (const node of list) {
      if (node.slug === slug) return { node, ancestors };
      const inChild = walk(node.children ?? [], [...ancestors, node]);
      if (inChild) return inChild;
    }
    return null;
  }
  return walk(nodes, []);
}
