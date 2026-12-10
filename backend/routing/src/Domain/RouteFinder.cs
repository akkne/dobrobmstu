namespace Routing.Domain;

internal static class RouteFinder
{
    internal static bool Allowed(RouteEdge edge, bool stepFree) =>
        edge.Access == "allowed" && (!stepFree || edge.StepFree == "yes");

    internal static RoutePath? Find(RoutingData data, Guid from, Guid to, bool stepFree)
    {
        var permitted = data.Edges.Where(edge => Allowed(edge, stepFree)).OrderBy(edge => edge.Id).ToArray();
        var outgoing = permitted.ToLookup(edge => edge.FromNodeId);
        var incoming = permitted.ToLookup(edge => edge.ToNodeId);
        var starts = data.PlaceNodes.Where(link => link.PlaceId == from).Select(link => link.NodeId).Order();
        var targets = data.PlaceNodes.Where(link => link.PlaceId == to).Select(link => link.NodeId).ToHashSet();
        var distances = new Dictionary<Guid, long>();
        var parents = new Dictionary<Guid, RouteEdge>();
        var queue = new PriorityQueue<Guid, (long Cost, Guid Node)>();

        foreach (var node in starts)
        {
            if (!outgoing.Contains(node) && !(from == to && incoming.Contains(node)))
                continue;
            distances.Add(node, 0);
            queue.Enqueue(node, (0, node));
        }

        while (queue.TryDequeue(out var node, out var priority))
        {
            if (priority.Cost != distances[node])
                continue;
            if (targets.Contains(node))
            {
                var path = new Stack<RouteEdge>();
                while (parents.TryGetValue(node, out var edge))
                {
                    path.Push(edge);
                    node = edge.FromNodeId;
                }
                return new(data.Nodes.Single(start => start.Id == node), path.ToArray());
            }
            foreach (var edge in outgoing[node])
            {
                var cost = priority.Cost + edge.DurationS;
                if (distances.TryGetValue(edge.ToNodeId, out var previous) && previous <= cost)
                    continue;
                distances[edge.ToNodeId] = cost;
                parents[edge.ToNodeId] = edge;
                queue.Enqueue(edge.ToNodeId, (cost, edge.ToNodeId));
            }
        }
        return null;
    }
}
