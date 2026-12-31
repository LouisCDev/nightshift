import {
  DescribeServicesCommand, ECSClient, paginateListClusters, paginateListServices,
  TagResourceCommand, UpdateServiceCommand,
} from '@aws-sdk/client-ecs';
import { SAVED, shift } from './shift.mjs';

const client = new ECSClient({});

const api = {
  async list() {
    const services = [];
    for await (const { clusterArns } of paginateListClusters({ client }, {})) {
      for (const cluster of clusterArns) {
        for await (const { serviceArns } of paginateListServices({ client }, { cluster, maxResults: 10 })) {
          if (!serviceArns.length) continue;
          const found = await client.send(new DescribeServicesCommand({ cluster, services: serviceArns, include: ['TAGS'] }));
          services.push(...found.services.map((s) => ({
            cluster, arn: s.serviceArn, name: s.serviceName, desired: s.desiredCount,
            tags: Object.fromEntries((s.tags ?? []).map((t) => [t.key, t.value])),
          })));
        }
      }
    }
    return services;
  },
  save: (s, count) => client.send(new TagResourceCommand({ resourceArn: s.arn, tags: [{ key: SAVED, value: String(count) }] })),
  scale: (s, desiredCount) => client.send(new UpdateServiceCommand({ cluster: s.cluster, service: s.arn, desiredCount })),
};

export const handler = async ({ action }) => {
  const result = await shift(action, api);
  console.log(JSON.stringify(result));
  if (result.failed.length) throw new Error(`Could not ${action}: ${result.failed.map((f) => f.service).join(', ')}`);
  return result;
};
