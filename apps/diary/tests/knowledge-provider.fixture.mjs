import { WorkerEntrypoint } from "cloudflare:workers";

const values = Array.from({ length: 1024 }, (_, index) => Number(index === 0));

export class EmbeddingFixture extends WorkerEntrypoint {
  async run(_model, { text: [text] }) {
    await this.env.DB.prepare("INSERT INTO fixture_embedding_calls DEFAULT VALUES").run();
    const title = text.split("\n", 1)[0];
    const gate = await this.env.DB.prepare(
      "UPDATE fixture_embedding_gates SET entered = 1 WHERE title = ? RETURNING title",
    )
      .bind(title)
      .first("title");
    if (gate) {
      const deadline = Date.now() + 10_000;
      while (
        !(await this.env.DB.prepare("SELECT released FROM fixture_embedding_gates WHERE title = ?")
          .bind(title)
          .first("released"))
      ) {
        if (Date.now() >= deadline) throw new Error("Fixture did not release the embedding");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }
    return { data: [values] };
  }
}

export class VectorFixture extends WorkerEntrypoint {
  async upsert(rows) {
    await this.env.DB.batch(
      rows.map(({ id }) =>
        this.env.DB.prepare("INSERT OR REPLACE INTO fixture_vectors (id) VALUES (?)").bind(id),
      ),
    );
  }

  async getByIds(ids) {
    const { results } = await this.env.DB.prepare("SELECT id FROM fixture_vectors").all();
    return results.filter(({ id }) => ids.includes(id)).map(({ id }) => ({ id, values }));
  }

  async deleteByIds(ids) {
    await this.env.DB.batch(
      ids.map((id) => this.env.DB.prepare("DELETE FROM fixture_vectors WHERE id = ?").bind(id)),
    );
  }

  async query() {
    const { results } = await this.env.DB.prepare("SELECT id FROM fixture_vectors").all();
    return { matches: results.map(({ id }) => ({ id, score: 0.9 })) };
  }
}

export default {
  async fetch(request, env) {
    const query = new URL(request.url).searchParams;
    const term = query.get("term") ?? "semantic";
    const embedding = query.has("keyword") ? undefined : values;
    return Response.json(await env.SEARCH.searchAgentKnowledge([term], embedding));
  },
};
