import {
  IdSchema,
  type NamedContributor,
  NamedContributorSchema,
  SaveStressContributorSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import {
  addStressContributor,
  listStressContributors,
  updateStressContributor,
} from "../db/stressContributors.ts";
import {
  contributorOrRefuse,
  onList,
  refuseTakenName,
  removedWithName,
} from "../domain/stressContributors.ts";

export type StressContributorRouteOptions = {
  db: Db;
  now: () => Date;
};

const ContributorParams = z.object({ id: z.coerce.number().pipe(IdSchema) });

function readContributor(db: Queryable, id: number): NamedContributor {
  return contributorOrRefuse(listStressContributors(db), id);
}

/**
 * /api/stress-contributors: list what can add to stress or relieve it, add one, rename
 * one and remove one. A removed one is off the list and stays on the ratings that named
 * it, and adding its name again puts that same one back. A new name shows on old ratings
 * too.
 *
 * None of these catches up on what is due first, since no snapshot holds a contributor.
 */
export const stressContributorRoutes: FastifyPluginAsyncZod<StressContributorRouteOptions> = async (
  app,
  options,
) => {
  const { db, now } = options;

  app.get("/", { schema: { response: { 200: z.array(NamedContributorSchema) } } }, async () =>
    onList(listStressContributors(db)),
  );

  app.post(
    "/",
    { schema: { body: SaveStressContributorSchema, response: { 201: NamedContributorSchema } } },
    async (request, reply) => {
      const { name } = request.body;
      reply.code(201);
      return inTransaction(db, (tx) => {
        const removed = removedWithName(listStressContributors(tx), name);
        if (!removed) {
          return addStressContributor(tx, name);
        }
        updateStressContributor(tx, removed.id, { name, removedAt: null });
        return readContributor(tx, removed.id);
      });
    },
  );

  app.patch(
    "/:id",
    {
      schema: {
        params: ContributorParams,
        body: SaveStressContributorSchema,
        response: { 200: NamedContributorSchema },
      },
    },
    async (request) => {
      const { name } = request.body;
      return inTransaction(db, (tx) => {
        const contributors = listStressContributors(tx);
        const { id } = contributorOrRefuse(contributors, request.params.id);
        refuseTakenName(contributors, id, name);
        updateStressContributor(tx, id, { name });
        return readContributor(tx, id);
      });
    },
  );

  app.delete(
    "/:id",
    { schema: { params: ContributorParams, response: { 204: z.undefined() } } },
    async (request, reply) => {
      const removedAt = now().toISOString();
      inTransaction(db, (tx) => {
        const { id } = readContributor(tx, request.params.id);
        updateStressContributor(tx, id, { removedAt });
      });
      reply.code(204);
    },
  );
};
